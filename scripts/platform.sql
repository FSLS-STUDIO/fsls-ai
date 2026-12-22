-- Run once in a transaction as the private Worker database role.
create schema fsls2;
revoke all on schema fsls2 from public;
create table fsls2.accounts (
 uid text primary key, email text not null, joined timestamptz default now(), prefs jsonb not null default '{}',
 pro boolean not null default false, expires timestamptz, suspended boolean not null default false,
 status text not null default 'none' check(status in ('none','pending','approved','rejected','expired','revoked')),
 overrides jsonb not null default '{}', reset_at timestamptz, requested timestamptz
);
create table fsls2.settings (version bigint generated always as identity primary key, config jsonb not null, changed timestamptz default now());
insert into fsls2.settings(config) values ('{"global":{"messages":40,"reasoning":40,"premium":40,"web":40,"deep":0,"uploads":40,"coding":40,"images":40,"long":40,"input":10000000,"output":3000000,"concurrent":1,"seconds":2},"Free":{},"Pro":{"messages":100,"deep":5},"Administrator":{"messages":100,"deep":5},"zone":"UTC","hour":0,"maintenance":false,"announcement":"","assistants":{},"dailyMicros":null,"alertMicros":null}');
create table fsls2.audit (id bigint generated always as identity primary key, actor text not null, target text, action text not null, details jsonb, at timestamptz default now());
create table fsls2.events (
 uid text not null, rid uuid not null, at timestamptz not null default now(), assistant text not null, tier text not null,
 state text not null default 'held', units jsonb not null, reserve bigint, actual bigint, provider text, latency integer, primary key(uid,rid)
);
create index on fsls2.events(uid,at);
create index on fsls2.events(at);
create index on fsls2.events(assistant,at);
revoke all on all tables in schema fsls2 from public;
alter table fsls2.accounts enable row level security;
alter table fsls2.events enable row level security;
alter table fsls2.audit enable row level security;
alter table fsls2.settings enable row level security;
-- split
create function fsls2.window_start(c jsonb,t timestamptz) returns timestamptz language sql stable as $$
 select (date_trunc('day',(t at time zone (c->>'zone'))-make_interval(hours=>(c->>'hour')::int))+make_interval(hours=>(c->>'hour')::int)) at time zone (c->>'zone')
$$;
-- split
create function fsls2.snapshot(who text, founder boolean, assistant_id text default '') returns jsonb language plpgsql as $$
declare a fsls2.accounts; c jsonb; ver bigint; tier text; limits jsonb; start_at timestamptz; totals jsonb; reset_time timestamptz;
begin
 select * into strict a from fsls2.accounts where uid=who;
 select config,version into c,ver from fsls2.settings order by version desc limit 1;
 tier:=case when founder then 'Administrator' when a.pro and (a.expires is null or a.expires>now()) then 'Pro' else 'Free' end;
 limits:=(c->'global')||(c->tier)||a.overrides;
 start_at:=fsls2.window_start(c,now());
 reset_time:=fsls2.window_start(c,start_at+interval '30 hours');
 select coalesce(jsonb_object_agg(k,n),'{}') into totals from (
 select k,sum(v::bigint) n from fsls2.events e cross join lateral jsonb_each_text(e.units) x(k,v)
 where e.uid=who and e.at>=greatest(start_at,a.reset_at) and (e.state='ok' or (e.state='held' and e.at>now()-interval '10 minutes')) group by k) t;
 return jsonb_build_object('plan',tier,'status',case when a.pro and a.expires<=now() then 'expired' else a.status end,'expires',a.expires,'suspended',a.suspended,'limits',limits,'used',totals,'nextReset',reset_time,'start',start_at,'version',ver,'prefs',a.prefs,'announcement',c->>'announcement','maintenance',c->'maintenance','rule',coalesce(c->'assistants'->assistant_id,'{}'));
end $$;
-- split
create function fsls2.reserve(who text, founder boolean, key_id uuid, aid text, charges jsonb, expected bigint) returns text language plpgsql as $$
declare s jsonb; c jsonb; l jsonb; rule jsonb; k text; v text; start_at timestamptz; price bigint; cap bigint; n bigint;
begin
 perform pg_advisory_xact_lock(7112301);
 perform 1 from fsls2.accounts where uid=who for update;
 s:=fsls2.snapshot(who,founder,aid);
 if (s->>'version')::bigint<>expected then return 'Configuration changed. Retry.'; end if;
 select config into c from fsls2.settings where version=expected;
 rule:=s->'rule'; l:=s->'limits'; start_at:=(s->>'start')::timestamptz;
 if (s->>'suspended')::boolean or (s->>'maintenance')::boolean or rule->>'enabled'='false' then return 'Chat unavailable for this account or assistant.'; end if;
 if exists(select 1 from fsls2.events where uid=who and rid=key_id) then return 'Duplicate request.'; end if;
 if (select count(*) from fsls2.events where uid=who and at>now()-interval '1 minute')>=30 then return 'Please pause before sending again.'; end if;
 if exists(select 1 from fsls2.events where uid=who and at>now()-make_interval(secs=>(l->>'seconds')::int)) then return 'Please pause before sending again.'; end if;
 if (select count(*) from fsls2.events where uid=who and state='held' and at>now()-interval '10 minutes') >= (l->>'concurrent')::int then return 'A request is already running.'; end if;
 for k,v in select * from jsonb_each_text(charges) loop
   if coalesce((s->'used'->>k)::bigint,0)+v::bigint>coalesce((l->>k)::bigint,0) then return k||' allowance unavailable. Reset '||(s->>'nextReset'); end if;
   if rule->'limits' ? k then
    select coalesce(sum((units->>k)::bigint),0) into n from fsls2.events where uid=who and assistant=aid and at>=greatest(start_at,(select reset_at from fsls2.accounts where uid=who)) and (state='ok' or (state='held' and at>now()-interval '10 minutes'));
    if n+v::bigint>(rule->'limits'->>k)::bigint then return aid||' '||k||' limit reached.'; end if;
   end if;
 end loop;
 cap:=(c->>'dailyMicros')::bigint; price:=(rule->>'reserveMicros')::bigint;
 if cap is not null and (coalesce(price,0)<=0 or exists(select 1 from fsls2.events where assistant<>'legacy' and at>=start_at and coalesce(actual,reserve) is null) or (select coalesce(sum(coalesce(actual,reserve)),0) from fsls2.events where at>=start_at)+price>cap) then return 'Platform spending safeguard active.'; end if;
 insert into fsls2.events(uid,rid,assistant,tier,units,reserve) values(who,key_id,aid,s->>'plan',charges,price);
 return 'ok';
end $$;
-- split
create function fsls2.manage(actor_id text, who text, op text, detail jsonb) returns void language plpgsql as $$
declare a fsls2.accounts; old_config jsonb; until_at timestamptz;
begin
 perform pg_advisory_xact_lock(7112301);
 if op in ('configure','rollback') then
  if op='rollback' then select config into strict old_config from fsls2.settings where version=(detail->>'version')::bigint; else old_config:=detail; end if;
  perform now() at time zone (old_config->>'zone');
  insert into fsls2.settings(config) values(old_config);
 else
  select * into strict a from fsls2.accounts where uid=who for update;
  if op in ('approve','reject') and a.status<>'pending' then raise exception 'No pending request'; end if;
  if op in ('activate','approve','extend') then
    until_at:=(detail->>'expires')::timestamptz;
    if until_at<=now() or (op='extend' and (not a.pro or a.expires is null or until_at is null or until_at<=a.expires)) then raise exception 'Check expiration'; end if;
    update fsls2.accounts set pro=true,expires=until_at,status='approved' where uid=who;
  elsif op in ('reject','revoke','downgrade','expire') then
    update fsls2.accounts set pro=false,expires=case when op='expire' then now() end,status=case op when 'reject' then 'rejected' when 'expire' then 'expired' else 'revoked' end where uid=who;
  elsif op='override' then update fsls2.accounts set overrides=detail where uid=who;
  elsif op in ('suspend','reinstate') and actor_id<>who then update fsls2.accounts set suspended=op='suspend' where uid=who;
  elsif op='reset' then update fsls2.accounts set reset_at=now() where uid=who;
  else raise exception 'Unsupported change'; end if;
 end if;
 insert into fsls2.audit(actor,target,action,details) values(actor_id,who,op,detail);
end $$;
-- split
revoke all on all functions in schema fsls2 from public;
