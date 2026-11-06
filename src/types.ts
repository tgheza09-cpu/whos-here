export type Meal = 'lunch' | 'dinner';
export type PresenceStatus = 'present' | 'absent';
export type Page = 'home' | 'planning' | 'shopping' | 'settings';

export interface Household {
  id: string;
  name: string;
  invite_code: string;
  created_by: string;
}

export interface Member {
  id: string;
  household_id: string;
  first_name: string;
  color: string;
  created_at?: string;
}

export interface Presence {
  id: string;
  household_id: string;
  member_id: string;
  meal_date: string;
  meal: Meal;
  status: PresenceStatus;
}

export interface MealGuest {
  id: string;
  household_id: string;
  meal_date: string;
  meal: Meal;
  name: string;
  created_by: string;
  created_at: string;
}

export interface ShoppingCategory {
  id: number;
  name: string;
  sort_order: number;
}

export interface ShoppingItem {
  id: string;
  household_id: string;
  name: string;
  quantity: string;
  category_id: number | null;
  is_purchased: boolean;
  created_by: string;
  updated_at: string;
  category?: ShoppingCategory | null;
}

export interface HouseholdData {
  household: Household;
  member: Member;
  members: Member[];
  presence: Presence[];
  guests: MealGuest[];
  categories: ShoppingCategory[];
  items: ShoppingItem[];
}
