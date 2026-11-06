import { supabase } from '../lib/supabase';
import type { HouseholdData } from '../types';

export async function loadHouseholdData(memberId: string): Promise<HouseholdData | null> {
  if (!supabase) return null;
  const memberResult = await supabase.from('members').select('*').eq('id', memberId).maybeSingle();
  if (memberResult.error) throw memberResult.error;
  if (!memberResult.data) return null;
  const member = memberResult.data;
  const householdId = member.household_id;

  const [householdResult, membersResult, presenceResult, guestsResult, categoriesResult, itemsResult] = await Promise.all([
    supabase.from('households').select('*').eq('id', householdId).single(),
    supabase.from('members').select('*').eq('household_id', householdId).order('created_at'),
    supabase.from('meal_presence').select('*').eq('household_id', householdId),
    supabase.from('meal_guests').select('*').eq('household_id', householdId).order('created_at'),
    supabase.from('shopping_categories').select('*').order('sort_order'),
    supabase.from('shopping_items').select('*').eq('household_id', householdId).order('is_purchased').order('created_at', { ascending: false }),
  ]);
  for (const result of [householdResult, membersResult, presenceResult, guestsResult, categoriesResult, itemsResult]) {
    if (result.error) throw result.error;
  }
  return {
    household: householdResult.data,
    member,
    members: membersResult.data ?? [],
    presence: presenceResult.data ?? [],
    guests: guestsResult.data ?? [],
    categories: categoriesResult.data ?? [],
    items: itemsResult.data ?? [],
  } as HouseholdData;
}
