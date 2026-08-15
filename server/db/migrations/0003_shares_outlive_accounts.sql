-- Публикация переживает удаление аккаунта.
--
-- Первая миграция объявила `shares.owner_id` как `on delete cascade` — и это прямо
-- противоречит обещанию, ради которого у публикаций отняли отзыв: ссылка, отданная классу,
-- не может перестать работать **ни по какой причине**. Каскад делал ровно это: учитель
-- уходит с площадки — и прошлогодняя ссылка у ученика отдаёт `404`. Владение становится
-- обнуляемым: `on delete set null`. Цена названа честно и в плане перехода, и в интерфейсе
-- удаления аккаунта — опубликованное остаётся опубликованным.
--
-- Снимок без владельца читается публично как любой другой (`GET /api/shares/:shareId`
-- владельца не спрашивает вовсе) и не попадает ни в чей список: `owner_id = $1` не
-- выполняется для `null` ни при каком аргументе.

alter table shares
  alter column owner_id drop not null,
  drop constraint shares_owner_id_fkey,
  add constraint shares_owner_id_fkey foreign key (owner_id) references users on delete set null;

-- Обнуление владельца — это `UPDATE` строки `shares`, который выполняет сама база, поэтому
-- триггер неизменяемости обязан его пропустить. Пропускается ровно один переход: владелец
-- был и стал `null`, всё остальное в строке совпадает байт в байт. Обратного пути нет —
-- `null` не превращается во владельца, — и содержимое ссылки по-прежнему не меняется ничем.
create or replace function shares_reject_update() returns trigger language plpgsql as $$
begin
  if old.owner_id is not null and new.owner_id is null
     and new.share_id is not distinct from old.share_id
     and new.title is not distinct from old.title
     and new.payload_hash is not distinct from old.payload_hash
     and new.created_at is not distinct from old.created_at then
    return new;
  end if;
  raise exception 'shares is immutable: published snapshot cannot be updated';
end;
$$;
