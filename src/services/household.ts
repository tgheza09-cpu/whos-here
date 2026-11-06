import { supabase } from '../lib/supabase';

export async function ensureAnonymousSession() {
  if (!supabase) throw new Error('La connexion à Supabase n’est pas configurée.');
  const { data: existing } = await supabase.auth.getSession();
  if (existing.session) return existing.session;
  const { data, error } = await supabase.auth.signInAnonymously();
  if (error) {
    if (error.message.toLowerCase().includes('anonymous')) {
      throw new Error('Activez les connexions anonymes dans Supabase, puis réessayez.');
    }
    throw error;
  }
  if (!data.session) throw new Error('La session n’a pas pu être créée.');
  return data.session;
}

export async function createHousehold(firstName: string, householdName: string) {
  if (!supabase) throw new Error('La connexion à Supabase n’est pas configurée.');
  await ensureAnonymousSession();
  const { data, error } = await supabase.rpc('create_household', {
    p_first_name: firstName.trim(),
    p_household_name: householdName.trim() || `Chez ${firstName.trim()}`,
  });
  if (error) throw error;
  return data as string;
}

export async function joinHousehold(firstName: string, inviteCode: string) {
  if (!supabase) throw new Error('La connexion à Supabase n’est pas configurée.');
  await ensureAnonymousSession();
  const { data, error } = await supabase.rpc('join_household', {
    p_first_name: firstName.trim(),
    p_invite_code: inviteCode.trim().toUpperCase(),
  });
  if (data === null) throw new Error('INVITE_NOT_FOUND');
  if (error) {
    if (error.message.includes('INVITE_NOT_FOUND')) throw new Error('Ce code ne correspond à aucun ménage. Vérifiez-le et réessayez.');
    if (error.message.includes('ALREADY_MEMBER')) throw new Error('Cette session appartient déjà à un ménage.');
    throw error;
  }
  return data as string;
}
