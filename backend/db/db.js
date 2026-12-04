import dotenv from "dotenv";
import { createClient } from "@supabase/supabase-js";
dotenv.config({ quiet: true });
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
);

module.exports = supabase;
