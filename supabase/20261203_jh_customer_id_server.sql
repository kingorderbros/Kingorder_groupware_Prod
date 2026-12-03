-- 2026-12-03 업체 번호(c1249 …)를 서버에서 받기 — v1.1.62
--
-- 문제: 업체 번호를 각자 화면이 '내 화면에 있는 가장 큰 번호 + 1' 로 만들었습니다.
--       다른 사람이 방금 등록한 업체가 내 화면에 아직 안 들어와 있으면(실시간 연결이 잠시 끊긴 경우 등)
--       같은 번호를 만들게 되고, 서버가 '이미 있는 번호' 로 거절해 내 등록은 저장되지 않았습니다.
--       화면에는 보이는데 새로고침하면 사라짐 (운영 2026-12-03 '7번가 본사' 사례).
-- 고침: 번호는 서버가 하나씩 내줍니다. 표에 있는 가장 큰 번호와 서버 카운터 중 큰 쪽 다음 번호를 줍니다
--       (예전 화면이 직접 만든 번호와도 겹치지 않게).
--
-- 실행: 개발 DB · 운영 DB 각각 SQL Editor 에서 한 번. 운영은 화면 코드(v1.1.62) 올리기 전에 먼저.
-- 되돌리기: drop function if exists public.next_customer_ids(int);  (화면은 함수가 없으면 예전 방식으로 만듭니다)

create table if not exists public.id_counters (
    kind text primary key,
    n    bigint not null default 0
);

create or replace function public.next_customer_ids(p_count int default 1)
returns bigint
language plpgsql security definer set search_path = public as $$
declare
    k     int := greatest(1, least(coalesce(p_count, 1), 5000));
    v_max bigint;
    v_end bigint;
begin
    if not public.kob_is_staff() then
        raise exception '직원만 업체 번호를 받을 수 있습니다' using errcode = '42501';
    end if;
    -- 두 사람이 동시에 받아도 차례대로
    perform pg_advisory_xact_lock(hashtext('kob_customer_id'));
    select coalesce(max((substring(id from '^c([0-9]+)$'))::bigint), 0) into v_max
      from public.customers where id ~ '^c[0-9]+$';
    insert into public.id_counters (kind, n) values ('customers', v_max + k)
        on conflict (kind) do update set n = greatest(public.id_counters.n, v_max) + k
        returning n into v_end;
    return v_end - k + 1;      -- 받은 첫 번호 (첫 번호 ~ 첫 번호 + k - 1 을 쓸 수 있음)
end $$;

revoke all on function public.next_customer_ids(int) from public, anon;
grant execute on function public.next_customer_ids(int) to authenticated;

-- 확인: 다음 번호가 지금 가장 큰 번호보다 큰지
-- select public.next_customer_ids(1);   -- (로그인 정보 없이 SQL Editor 에서는 kob_is_staff() 가 false 라 오류가 정상)
select (select max((substring(id from '^c([0-9]+)$'))::bigint) from public.customers where id ~ '^c[0-9]+$') as "지금 가장 큰 업체 번호",
       (select n from public.id_counters where kind = 'customers') as "서버 카운터(처음엔 비어 있음)";

-- ---------- 계약(CTR-0001) · 견적(QT-0001) 번호도 서버에서 (v1.1.65) · 상담 · 협업 · 업무(AS 포함) (v1.1.66) ----------
-- v1.1.66 추가분만 다시 실행해도 됨 (create or replace)
-- 같은 문제: 화면이 '내 목록의 가장 큰 번호 + 1' 로 만들어 두 사람이 같은 번호를 만들 수 있었음
create or replace function public.next_doc_ids(p_kind text, p_count int default 1)
returns bigint
language plpgsql security definer set search_path = public as $$
declare
    k     int := greatest(1, least(coalesce(p_count, 1), 5000));
    v_max bigint;
    v_end bigint;
begin
    if not public.kob_is_staff() then
        raise exception '직원만 번호를 받을 수 있습니다' using errcode = '42501';
    end if;
    perform pg_advisory_xact_lock(hashtext('kob_doc_id:' || coalesce(p_kind, '')));
    if p_kind = 'contracts' then
        select coalesce(max((substring(id from '^CTR-([0-9]+)$'))::bigint), 0) into v_max from public.contracts where id ~ '^CTR-[0-9]+$';
    elsif p_kind = 'quotes' then
        select coalesce(max((substring(id from '^QT-([0-9]+)$'))::bigint), 0) into v_max from public.quotes where id ~ '^QT-[0-9]+$';
    -- v1.1.66 상담(CASE-0001) · 협업 요청(collab_12) · 운영업무센터(W-2608-0001, AS 포함) · 영업업무센터(S-2608-0001)
    elsif p_kind = 'cases' then
        select coalesce(max((substring(id from '^CASE-([0-9]+)$'))::bigint), 0) into v_max from public.cases where id ~ '^CASE-[0-9]+$';
    elsif p_kind = 'collab' then
        select coalesce(max((substring(id from 'collab_([0-9]+)$'))::bigint), 0) into v_max from public.collab_requests where id ~ 'collab_[0-9]+$';
    elsif p_kind = 'works_ops' then
        select coalesce(max((substring(id from '^W-2608-([0-9]+)$'))::bigint), 0) into v_max from public.works where id ~ '^W-2608-[0-9]+$';
    elsif p_kind = 'works_sales' then
        select coalesce(max((substring(id from '^S-2608-([0-9]+)$'))::bigint), 0) into v_max from public.works where id ~ '^S-2608-[0-9]+$';
    else
        raise exception '모르는 번호 종류: %', p_kind using errcode = '22023';
    end if;
    insert into public.id_counters (kind, n) values ('doc:' || p_kind, v_max + k)
        on conflict (kind) do update set n = greatest(public.id_counters.n, v_max) + k
        returning n into v_end;
    return v_end - k + 1;
end $$;

revoke all on function public.next_doc_ids(text, int) from public, anon;
grant execute on function public.next_doc_ids(text, int) to authenticated;
-- 되돌리기: drop function if exists public.next_doc_ids(text, int);
