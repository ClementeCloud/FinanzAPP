import {
  Briefcase,
  Car,
  CreditCard,
  Dumbbell,
  Film,
  Gift,
  GraduationCap,
  HeartPulse,
  Home,
  PawPrint,
  Plane,
  ShoppingCart,
  Sparkles,
  Tag,
  Utensils,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import {
  CATEGORY_COLORS,
  type BudgetIconKey,
  type Category,
  type CustomCategoryItem,
} from '../types/finance';

export const BUDGET_ICON_COMPONENTS: Record<BudgetIconKey, LucideIcon> = {
  cart: ShoppingCart,
  utensils: Utensils,
  car: Car,
  dumbbell: Dumbbell,
  zap: Zap,
  film: Film,
  heart: HeartPulse,
  tag: Tag,
  home: Home,
  plane: Plane,
  paw: PawPrint,
  gift: Gift,
  graduation: GraduationCap,
  sparkles: Sparkles,
};

export const BUDGET_ICON_OPTIONS: { key: BudgetIconKey; label: string }[] = [
  { key: 'tag', label: 'General' },
  { key: 'cart', label: 'Súper' },
  { key: 'utensils', label: 'Comida' },
  { key: 'car', label: 'Auto' },
  { key: 'home', label: 'Hogar' },
  { key: 'plane', label: 'Viajes' },
  { key: 'paw', label: 'Mascotas' },
  { key: 'heart', label: 'Salud' },
  { key: 'dumbbell', label: 'Deporte' },
  { key: 'film', label: 'Ocio' },
  { key: 'zap', label: 'Servicios' },
  { key: 'gift', label: 'Regalos' },
  { key: 'graduation', label: 'Estudio' },
  { key: 'sparkles', label: 'Extra' },
];

const BUILTIN_ICON_MAP: Record<string, LucideIcon> = {
  Súper: ShoppingCart,
  Comida: Utensils,
  Transporte: Car,
  Gimnasio: Dumbbell,
  Servicios: Zap,
  Entretenimiento: Film,
  Salud: HeartPulse,
  Otros: Tag,
  'Pago de tarjeta': CreditCard,
  Nómina: Briefcase,
  Extra: Sparkles,
};

export function getCategoryColor(
  category: Category,
  customCategories: CustomCategoryItem[] = [],
  overrideColor?: string
): string {
  if (overrideColor) return overrideColor;
  const custom = customCategories.find(
    (c) => c.name.toLowerCase() === category.toLowerCase()
  );
  if (custom?.color) return custom.color;
  return CATEGORY_COLORS[category] ?? '#0A84FF';
}

interface CategoryIconProps {
  category: Category;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  customCategories?: CustomCategoryItem[];
  overrideColor?: string;
  overrideIcon?: BudgetIconKey;
}

export function CategoryIcon({
  category,
  size = 'md',
  customCategories = [],
  overrideColor,
  overrideIcon,
}: CategoryIconProps) {
  const customMatch = customCategories.find(
    (c) => c.name.toLowerCase() === category.toLowerCase()
  );
  const Icon =
    (overrideIcon ? BUDGET_ICON_COMPONENTS[overrideIcon] : undefined) ??
    (customMatch?.icon ? BUDGET_ICON_COMPONENTS[customMatch.icon] : undefined) ??
    BUILTIN_ICON_MAP[category] ??
    Tag;
  const color = getCategoryColor(category, customCategories, overrideColor);

  const boxClass =
    size === 'xs'
      ? 'h-5 w-5 rounded-[6px]'
      : size === 'sm'
        ? 'h-8 w-8 rounded-[10px]'
        : size === 'lg'
          ? 'h-11 w-11 rounded-[14px]'
          : 'h-10 w-10 rounded-[12px]';
  const iconSize = size === 'xs' ? 12 : size === 'sm' ? 15 : size === 'lg' ? 20 : 18;

  return (
    <span
      className={`${boxClass} inline-flex shrink-0 items-center justify-center`}
      style={{
        backgroundColor: `${color}1F`,
        color,
      }}
      aria-hidden="true"
    >
      <Icon size={iconSize} strokeWidth={2.1} />
    </span>
  );
}
