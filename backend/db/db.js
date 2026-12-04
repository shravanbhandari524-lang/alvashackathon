// db/db.js
import { createClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";

const supabase = createClient(env.supabaseUrl, env.supabaseKey, {
  auth: { persistSession: false },
});

export default supabase;
