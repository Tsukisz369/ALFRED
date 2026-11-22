import { json, sameOrigin, getUser } from "../_auth.js";

async function ensureProfileTable(db) {
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS user_profiles (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      display_name TEXT,
      gender_identity TEXT,
      treatment TEXT,
      occupation TEXT,
      education TEXT,
      interests TEXT,
      goals TEXT,
      about TEXT,
      onboarding_completed INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    )
  `).run();
}

function clean(value, max) {
  return String(value ?? "").trim().slice(0, max);
}

export async function onRequestGet({ request, env }) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  try {
    await ensureProfileTable(env.DB);
    const profile = await env.DB.prepare(
      "SELECT display_name, gender_identity, treatment, occupation, education, interests, goals, about, onboarding_completed, updated_at FROM user_profiles WHERE user_id = ?"
    ).bind(user.id).first();
    return json({ profile: profile ? { ...profile, onboarding_completed: Boolean(profile.onboarding_completed) } : null });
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
  const values = {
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
    await ensureProfileTable(env.DB);
    await env.DB.prepare(`
      INSERT INTO user_profiles
      (user_id, display_name, gender_identity, treatment, occupation, education, interests, goals, about, onboarding_completed, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        display_name=excluded.display_name,
        gender_identity=excluded.gender_identity,
        treatment=excluded.treatment,
        occupation=excluded.occupation,
        education=excluded.education,
        interests=excluded.interests,
        goals=excluded.goals,
        about=excluded.about,
        onboarding_completed=excluded.onboarding_completed,
        updated_at=excluded.updated_at
    `).bind(user.id, values.display_name, values.gender_identity, values.treatment, values.occupation, values.education, values.interests, values.goals, values.about, values.onboarding_completed, values.updated_at).run();
    return json({ ok: true, profile: { ...values, onboarding_completed: Boolean(values.onboarding_completed) } });
  } catch (error) {
    return json({ error: "Não foi possível salvar o perfil.", detail: error.message }, 500);
  }
}
