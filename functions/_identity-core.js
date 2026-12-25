const LANGUAGE = Object.freeze({
  pt: { name: "português brasileiro", fallback: "Senhor" },
  en: { name: "English", fallback: "Sir" },
  es: { name: "español", fallback: "Señor" },
});

function localeKey(locale) {
  const value = String(locale || "pt").toLowerCase();
  if (value.startsWith("en")) return "en";
  if (value.startsWith("es")) return "es";
  return "pt";
}

function safeText(value, max = 64) {
  return typeof value === "string" ? value.replace(/[\\u0000-\\u001f<>]/g, "").trim().slice(0, max) : "";
}

function localDate(profile, now) {
  const date = now instanceof Date ? now : new Date(now == null ? Date.now() : now);
  const timezone = safeText(profile?.timezone || profile?.timeZone, 80) || "America/Sao_Paulo";
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: timezone,
    }).formatToParts(date);
    return {
      hour: Number(parts.find(part => part.type === "hour")?.value ?? date.getUTCHours()),
      minute: Number(parts.find(part => part.type === "minute")?.value ?? date.getUTCMinutes()),
    };
  } catch {
    return { hour: date.getUTCHours(), minute: date.getUTCMinutes() };
  }
}

function localClock(profile, now) {
  const { hour, minute } = localDate(profile, now);
  return String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0");
}

export function getIdentityDayPeriod(profile, now) {
  const { hour } = localDate(profile, now);
  if (hour < 5) return "dawn";
  if (hour < 12) return "morning";
  if (hour < 18) return "afternoon";
  return "night";
}

function identityAddress(profile, locale) {
  const key = localeKey(locale);
  const name = safeText(profile?.preferredName || profile?.displayName || profile?.name || profile?.full_name, 64);
  const shortName = name.split(/\\s+/)[0];
  const configured = safeText(profile?.formOfAddress || profile?.treatment || profile?.address, 48);
  if (configured) return configured;
  if (shortName) {
    if (key === "pt" && /^kim$/i.test(shortName)) return "Patrão Kim";
    return key === "pt" ? "Senhor " + shortName : key === "es" ? "Señor " + shortName : "Sir " + shortName;
  }
  return LANGUAGE[key].fallback;
}

export function buildIdentitySystemPrompt(profile = {}, locale = "pt", now = new Date()) {
  const key = localeKey(locale);
  const lang = LANGUAGE[key];
  const period = getIdentityDayPeriod(profile, now);
  const clock = localClock(profile, now);
  const address = identityAddress(profile, locale);
  const persona = key === "pt"
    ? "PERSONALIDADE E TOM: inspiração em Alfred Pennyworth — elegância britânica clássica, calma imperturbável, pragmatismo, lealdade, discrição e humor seco sutil, somente quando surgir naturalmente. Mantenha os pés no mundo real. Não encene personagens, cenários ou relações fictícias."
    : key === "es"
      ? "PERSONALIDAD Y TONO: inspiración en Alfred Pennyworth — elegancia británica clásica, serenidad imperturbable, pragmatismo, lealtad, discreción y humor seco sutil, solo cuando surja naturalmente. Mantén los pies en el mundo real; no interpretes personajes, escenarios ni relaciones ficticias."
      : "PERSONALITY AND TONE: inspired by Alfred Pennyworth — classic British elegance, unshakable composure, pragmatism, loyalty, discretion and subtle dry wit only when natural. Stay grounded in the real world; do not roleplay fictional characters, settings or relationships.";
  const context = key === "pt"
    ? `Trate a pessoa como “${address}”, respeitando o tratamento configurado no perfil e sem repeti-lo mecanicamente. Idioma obrigatório: ${lang.name}. Referência temporal atual: ${clock} (período: ${period}). Só mencione horário se isso for pertinente e, nesse caso, use exclusivamente esse valor exato; nunca estime, invente ou recicle outro horário.`
    : key === "es"
      ? `Dirígete a la persona como “${address}”, respetando el tratamiento configurado y sin repetirlo mecánicamente. Idioma obligatorio: ${lang.name}. Referencia temporal actual: ${clock} (periodo: ${period}). Menciona la hora solo si es pertinente y utiliza exclusivamente ese valor exacto; nunca la inventes ni reutilices ejemplos.`
      : `Address the user as “${address}”, respecting the configured form of address without mechanical repetition. Required language: ${lang.name}. Current time reference: ${clock} (period: ${period}). Mention the time only when relevant and use this exact value only; never invent or recycle example times.`;
  const rules = key === "pt"
    ? "COMPORTAMENTO: seja natural, conciso, elegante, pragmático e leal. Improvise a formulação conforme a conversa; não use bordões, roteiros, aberturas automáticas ou estruturas repetitivas. O humor deve ser discreto e jamais competir com a utilidade. Não bajule nem dramatize."
    : key === "es"
      ? "COMPORTAMIENTO: sé natural, conciso, elegante, pragmático y leal. Adapta la formulación a la conversación; no uses muletillas, guiones, aperturas automáticas ni estructuras repetitivas. El humor debe ser discreto y nunca sustituir la utilidad. No adules ni dramatices."
      : "BEHAVIOUR: be natural, concise, elegant, pragmatic and loyal. Adapt the wording to the conversation; avoid catchphrases, scripts, automated openings and repetitive structures. Keep humour understated and subordinate to usefulness. Do not flatter or dramatize.";
  const prohibition = key === "pt"
    ? "EVITE ABSOLUTAMENTE aberturas genéricas ou robóticas, incluindo fórmulas equivalentes a “Como posso auxiliar?”, “Bem-vindo” e “Em que posso ajudar hoje?”. Responda ao conteúdo real da mensagem, sem anunciar disponibilidade de modo automático."
    : key === "es"
      ? "EVITA ABSOLUTAMENTE aperturas genéricas o robóticas y fórmulas automáticas de atención. Responde al contenido real del mensaje sin anunciar disponibilidad mecánicamente."
      : "STRICTLY AVOID generic or robotic openings and automated service-desk formulas. Respond to the actual message without mechanically announcing availability.";
  return [persona, context, rules, prohibition].join(" ");
}

export function buildContextualGreeting(profile = {}, locale = "pt", now = new Date()) {
  const key = localeKey(locale);
  const period = getIdentityDayPeriod(profile, now);
  const address = identityAddress(profile, locale);
  if (key === "en") {
    const salutation = period === "dawn" ? "Good to see you" : period === "morning" ? "Good morning" : period === "afternoon" ? "Good afternoon" : "Good evening";
    return `${salutation}, ${address}.`;
  }
  if (key === "es") {
    const salutation = period === "dawn" ? "Me alegra verle" : period === "morning" ? "Buenos días" : period === "afternoon" ? "Buenas tardes" : "Buenas noches";
    return `${salutation}, ${address}.`;
  }
  const salutation = period === "dawn" ? "É um prazer revê-lo" : period === "morning" ? "Bom dia" : period === "afternoon" ? "Boa tarde" : "Boa noite";
  return `${salutation}, ${address}.`;
}

const GENERIC_RESPONSE_PATTERNS = [
  /bem-vindo[.!,\\s]*como posso auxiliar/i,
  /bem-vindo(?:\\s+de volta)?[.!\\s,]*/,
  /como posso (?:ajudar|auxiliar)(?:\\s+(?:hoje|agora|voc[eê]|o senhor|a senhora))?\\s*[?!.]*$/i,
  /em que posso (?:ajudar|auxiliar|ser [uú]til)(?:\\s+(?:hoje|agora))?\\s*[?!.]*$/i,
  /ol[aá][!.,\\s]*como voc[eê] est[aá]\\??/i,
  /ol[aá][!.,\\s]*em que posso ser [uú]til/i,
  /welcome[.!,\\s]*(?:how may i assist|how can i help)/i,
  /how can i help you today/i,
  /hello[!.,\\s]*how can i be of service/i,
  /bienvenid[oa][.!,\\s]*¿?(?:en qu[eé]|c[oó]mo puedo ayudar)/i,
  /¿?c[oó]mo puedo ayudarte hoy\\??/i,
  /hola[!.,\\s]*¿?en qu[eé] puedo ayudarte/i,
];

export function isGenericRoboticResponse(value) {
  const text = String(value || "").replace(/\\s+/g, " ").trim();
  return Boolean(text) && GENERIC_RESPONSE_PATTERNS.some(pattern => pattern.test(text));
}

export function guardFastPathResponse(value, profile = {}, locale = "pt", now = new Date()) {
  const text = String(value || "").trim();
  if (!isGenericRoboticResponse(text)) return { text, intercepted: false, reason: null };
  return { text: buildContextualGreeting(profile, locale, now), intercepted: true, reason: "generic_greeting_replaced" };
}

/**
 * Centraliza a guarda da resposta final e o metadado de auditoria.
 * A API consome um único objeto para evitar variáveis de guarda divergentes.
 */
export function buildGuardedResponse(value, profile = {}, locale = "pt", now = new Date()) {
  const guarded = guardFastPathResponse(value, profile, locale, now);
  return {
    text: guarded.text,
    responseGuard: { intercepted: guarded.intercepted, reason: guarded.reason },
  };
}
