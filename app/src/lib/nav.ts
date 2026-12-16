import {
  Bot, FileOutput, FolderKanban, LayoutDashboard, type LucideIcon, Monitor, Palette, PlusCircle, Settings, Globe, BarChart3,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon };

export const NAV: NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/projects", label: "Projects", icon: FolderKanban },
  { href: "/new", label: "New Conversion", icon: PlusCircle },
  { href: "/agents", label: "AI Agents", icon: Bot },
  { href: "/design-system", label: "Design System", icon: Palette },
  { href: "/preview-qa", label: "Preview & QA", icon: Monitor },
  { href: "/export", label: "Elementor Export", icon: FileOutput },
  { href: "/wordpress", label: "WordPress Connections", icon: Globe },
  { href: "/reports", label: "Reports", icon: BarChart3 },
  { href: "/settings", label: "Settings", icon: Settings },
];
