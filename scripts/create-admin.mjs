#!/usr/bin/env node
/**
 * Vytvoření (nebo povýšení) administrátorského účtu.
 *
 * Použití:
 *   node --env-file=.env.local scripts/create-admin.mjs admin@firma.cz [role]
 * Heslo se zadá interaktivně (nezobrazuje se v historii příkazů).
 * role: "owner" (výchozí) nebo "admin".
 *
 * Vyžaduje NEXT_PUBLIC_SUPABASE_URL a SUPABASE_SECRET_KEY (service role).
 */
import { createClient } from "@supabase/supabase-js";
import readline from "node:readline";

const [email, role = "owner"] = process.argv.slice(2);
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !["owner", "admin"].includes(role)) {
  console.error("Použití: node --env-file=.env.local scripts/create-admin.mjs admin@firma.cz [owner|admin]");
  process.exit(1);
}
if (!url || !key) {
  console.error("Chybí NEXT_PUBLIC_SUPABASE_URL nebo SUPABASE_SECRET_KEY.");
  process.exit(1);
}

function askHidden(q) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => rl.output.write(s.includes(q) ? s : "");
    rl.question(q, (a) => {
      rl.close();
      process.stdout.write("\n");
      resolve(a);
    });
  });
}

const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

// existuje už uživatel?
let userId = null;
for (let page = 1; page < 50 && !userId; page++) {
  const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
  if (error) throw error;
  userId = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase())?.id ?? null;
  if (data.users.length < 200) break;
}

if (!userId) {
  const password = await askHidden("Heslo nového administrátora (min. 12 znaků): ");
  if (password.length < 12) {
    console.error("Heslo musí mít alespoň 12 znaků.");
    process.exit(1);
  }
  const { data, error } = await supabase.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  userId = data.user.id;
  console.log(`Vytvořen uživatel ${email}.`);
} else {
  console.log(`Uživatel ${email} již existuje – přidávám oprávnění administrátora.`);
}

const { error } = await supabase.from("admin_users").upsert({ id: userId, email: email.toLowerCase(), role });
if (error) throw error;
console.log(`Hotovo: ${email} je administrátor (role ${role}). Přihlášení: /admin/login`);
