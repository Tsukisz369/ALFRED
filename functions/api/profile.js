import { json, sameOrigin, getUser } from "../_auth.js";

async function ensureContextColumns(db) {
  const columns = await db.prepare("PRAGMA table_info(user_profiles)").all();
  const names = new Set((columns.results || []).map(column => column.name));
  if (!names.has("country_region")) await db.prepare("ALTER TABLE user_profiles ADD COLUMN country_region TEXT").run();
  if (!names.has("birth_date")) await db.prepare("ALTER TABLE user_profiles ADD COLUMN birth_date TEXT").run();
  if (!names.has("preferred_language")) await db.prepare("ALTER TABLE user_profiles ADD COLUMN preferred_language TEXT").run();
}

function clean(value, max) {
  return String(value ?? "").trim().slice(0, max);
}

export async function onRequestGet({ request, env }) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  try {
    await ensureContextColumns(env.DB);
    const profile = await env.DB.prepare(
      "SELECT display_name, gender_identity, treatment, occupation, education, interests, goals, about, avatar_data, country_region, birth_date, preferred_language, onboarding_completed, updated_at FROM user_profiles WHERE user_id = ?"
    ).bind(user.id).first();
    const cf = request.cf || {};
    return json({ profile: profile ? { ...profile, onboarding_completed: Boolean(profile.onboarding_completed), context: { country: cf.country || "", region: cf.region || "", timezone: cf.timezone || "" } } : { country_region: "", birth_date: "", preferred_language: "", context: { country: cf.country || "", region: cf.region || "", timezone: cf.timezone || "" } } });
  } catch (error) {
    return json({ error: "Não foi possível carregar o perfil.", detail: error.message }, 500);
  }
}

export async function onRequestPut({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "Origem não permitida." }, 403);
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Dados inválidos." }, 400); }

  const gender = clean(body.gender_identity, 40);
  const treatment = clean(body.treatment, 30);
  const allowedTreatments = ["Senhor", "Senhora", "Senhorita", "Senhorio", "Mestre", "Doutor", "Doutora", "Você"];
  if (treatment && !allowedTreatments.includes(treatment)) {
    return json({ error: "Forma de tratamento inválida." }, 400);
  }
  await ensureContextColumns(env.DB);
  const existingProfile = await env.DB.prepare("SELECT avatar_data FROM user_profiles WHERE user_id = ?").bind(user.id).first();
  const avatarData = body.avatar_data === undefined ? (existingProfile?.avatar_data || null) : String(body.avatar_data || "");
  if (avatarData && (!/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(avatarData) || avatarData.length > 160000)) {
    return json({ error: "Imagem inválida. Use uma foto JPG, PNG ou WebP de até 120 KB." }, 400);
  }
  const values = {
    avatar_data: avatarData || null,
    country_region: clean(body.country_region, 12).toUpperCase(),
    birth_date: /^\d{4}-\d{2}-\d{2}$/.test(clean(body.birth_date, 10)) ? clean(body.birth_date, 10) : "",
    preferred_language: ["pt-BR","en","es"].includes(clean(body.preferred_language, 8)) ? clean(body.preferred_language, 8) : "",
    display_name: clean(body.display_name, 60) || clean(user.name, 60),
    gender_identity: gender,
    treatment: treatment || "Você",
    occupation: clean(body.occupation, 100),
    education: clean(body.education, 120),
    interests: clean(body.interests, 500),
    goals: clean(body.goals, 500),
    about: clean(body.about, 700),
    onboarding_completed: body.onboarding_completed === false ? 0 : 1,
    updated_at: new Date().toISOString(),
  };
  try {
    await env.DB.prepare(`
      INSERT INTO user_profiles
      (user_id, display_name, gender_identity, treatment, occupation, education, interests, goals, about, avatar_data, country_region, birth_date, preferred_language, onboarding_completed, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        display_name=excluded.display_name,
        gender_identity=excluded.gender_identity,
        treatment=excluded.treatment,
        occupation=excluded.occupation,
        education=excluded.education,
        interests=excluded.interests,
        goals=excluded.goals,
        about=excluded.about,
        avatar_data=excluded.avatar_data,
        country_region=excluded.country_region,
        birth_date=excluded.birth_date,
        preferred_language=excluded.preferred_language,
        onboarding_completed=excluded.onboarding_completed,
        updated_at=excluded.updated_at
    `).bind(user.id, values.display_name, values.gender_identity, values.treatment, values.occupation, values.education, values.interests, values.goals, values.about, values.avatar_data, values.country_region, values.birth_date, values.preferred_language, values.onboarding_completed, values.updated_at).run();
    const cf = request.cf || {};\n    return json({ ok: true, profile: { ...values, onboarding_completed: Boolean(values.onboarding_completed), context: { country: cf.country || "", region: cf.region || "", timezone: cf.timezone || "" } } });
  } catch (error) {
    return json({ error: "Não foi possível salvar o perfil.", detail: error.message }, 500);
  }
}
