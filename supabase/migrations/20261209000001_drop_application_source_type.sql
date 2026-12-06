-- applications.source_type 沒有任何功能使用，移除。
-- 應募是怎麼來的不另外記錄；職缺匯入的來源（URL／PDF）之後記在 import_jobs。
alter table public.applications drop column source_type;
