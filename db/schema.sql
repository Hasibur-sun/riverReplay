create table if not exists station (
  id int primary key, code text not null, name text not null, river text, district text,
  lat double precision not null, lon double precision not null);
create table if not exists flood (
  id text primary key, title text not null, starts date not null, ends date not null, focus date not null,
  kind text not null, route text not null, headline text not null, source text not null, url text,
  check (starts <= focus and focus <= ends));
-- One row per gauge per flood. NULL means the source does not say.
create table if not exists observation (
  flood_id text references flood on delete cascade, station_id int references station,
  danger_m numeric(6,2), peak_m numeric(6,2), peak_date date, days_above int,
  periods_complete boolean not null default false, note text,
  primary key (flood_id, station_id));
create table if not exists above_period (
  flood_id text, station_id int, starts date, ends date,
  primary key (flood_id, station_id, starts),
  foreign key (flood_id, station_id) references observation on delete cascade, check (starts <= ends));
-- Raw instrument readings, as imported. A day without a row is a gap, never filled in.
create table if not exists reading (
  station_id int references station, at timestamptz, level_m numeric(6,2) not null, danger_m numeric(6,2),
  primary key (station_id, at));

-- The exact JSON the page reads. Imported readings appear as each day's highest level (Dhaka time).
create or replace view replay as
select json_build_object(
  'stations', (select json_agg(json_build_object('id',id,'code',code,'name',name,'river',river,'district',district,'lat',lat,'lon',lon) order by id) from station),
  'floods', (select json_agg(json_build_object('id',f.id,'title',f.title,'start',f.starts,'end',f.ends,'focus',f.focus,'kind',f.kind,
      'route',f.route,'headline',f.headline,'source',f.source,'url',f.url,'obs',
      coalesce((select json_agg(json_build_object('s',o.station_id,'dl',o.danger_m,'peak',o.peak_m,'date',o.peak_date,'days',o.days_above,
          'complete',o.periods_complete,'note',o.note,
          'periods', coalesce((select json_agg(json_build_array(p.starts,p.ends) order by p.starts) from above_period p where p.flood_id=o.flood_id and p.station_id=o.station_id),'[]'::json),
          'readings', coalesce((select json_agg(json_build_array(d,m) order by d) from (
              select (r.at at time zone 'Asia/Dhaka')::date d, max(r.level_m) m from reading r
              where r.station_id=o.station_id and (r.at at time zone 'Asia/Dhaka')::date between f.starts and f.ends group by 1) q),'[]'::json)
        ) order by o.station_id) from observation o where o.flood_id=f.id),'[]'::json)) order by f.starts) from flood f)) as doc;
