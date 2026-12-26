-- Remove historical cache entries whose question or answer is personal, temporal,
-- or the generic identity-refusal text that caused the production poisoning.
DELETE FROM alfred_answer_cache
WHERE lower(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(
  coalesce(question, '') || ' ' || coalesce(answer, ''),
  'á','a'),'à','a'),'ã','a'),'â','a'),'é','e'),'ê','e'),'í','i'),'ó','o'),'ô','o'),'ú','u'))
  LIKE '%quem sou eu%'
  OR lower(replace(coalesce(question,''),'á','a')) LIKE '%ola alfred, como esta hoje%'
  OR lower(coalesce(question,'')) LIKE '%who am i%'
  OR lower(replace(coalesce(question,''),'ê','e')) LIKE '%me fale sobre voce%'
  OR lower(replace(coalesce(question,''),'ê','e')) LIKE '%fale sobre voce%'
  OR lower(replace(coalesce(question,''),'ê','e')) LIKE '%quem e voce%'
  OR lower(coalesce(question,'')) LIKE '%who are you%'
  OR lower(coalesce(question,'')) LIKE '%what are you%'
  OR lower(replace(replace(coalesce(question,''),'é','e'),'ê','e')) LIKE '%qual e o meu nome%'
  OR lower(coalesce(question,'')) LIKE '%qual meu nome%'
  OR lower(coalesce(question,'')) LIKE '%como me chamo%'
  OR lower(coalesce(question,'')) LIKE '%me conhece%'
  OR lower(coalesce(question,'')) LIKE '%o que voce sabe sobre mim%'
  OR lower(coalesce(question,'')) LIKE '%sobre mim%'
  OR lower(coalesce(question,'')) LIKE '%meu perfil%'
  OR lower(replace(replace(coalesce(question,''),'ç','c'),'õ','o')) LIKE '%minhas informacoes%'
  OR lower(coalesce(question,'')) LIKE '%meus dados%'
  OR lower(coalesce(question,'')) LIKE '%sou seu criador%'
  OR lower(coalesce(question,'')) LIKE '%eu sou seu criador%'
  OR lower(coalesce(question,'')) LIKE '%bom dia%'
  OR lower(coalesce(question,'')) LIKE '%boa tarde%'
  OR lower(coalesce(question,'')) LIKE '%boa noite%'
  OR lower(replace(coalesce(question,''),'á','a')) LIKE '%como esta hoje%'
  OR lower(coalesce(question,'')) LIKE '%como me chamo%'
  OR lower(coalesce(question,'')) LIKE '%que horas%'
  OR lower(coalesce(question,'')) LIKE '%que dia%'
  OR lower(coalesce(question,'')) LIKE '%what is my name%'
  OR lower(coalesce(question,'')) LIKE '%what time is it%'
  OR lower(coalesce(question,'')) LIKE '%what day is it%'
  OR lower(replace(replace(replace(replace(replace(coalesce(answer,''),'ã','a'),'ç','c'),'õ','o'),'ê','e'),'á','a')) LIKE '%nao tenho acesso a informacoes pessoais%'
  OR lower(replace(replace(replace(replace(replace(coalesce(answer,''),'ã','a'),'ç','c'),'õ','o'),'ê','e'),'á','a')) LIKE '%nao tenho informacoes pessoais sobre voce%'
  OR lower(replace(replace(coalesce(answer,''),'ê','e'),'é','e')) LIKE '%voce e o usuario que esta interagindo comigo%'
  OR lower(coalesce(answer,'')) LIKE '%i do not have access to personal information%';
