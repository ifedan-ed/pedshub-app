import { Tabs } from "expo-router";

import { Icon, type IconName } from "@/components/Icon";
import { useColors } from "@/lib/theme";

const TABS: [string, string, IconName][] = [
  ["index", "Home", "home"],
  ["study", "Study", "target"],
  ["plans", "Plans", "clipboard"],
  ["cards", "Cards", "cards"],
  ["library", "Library", "book"],
  ["more", "More", "menu"],
];

export default function TabsLayout() {
  const colors = useColors();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.border },
        tabBarLabelStyle: { fontSize: 11.5, fontWeight: "700" },
      }}
    >
      {TABS.map(([name, title, icon]) => (
        <Tabs.Screen key={name} name={name} options={{ title, tabBarIcon: ({ color }) => <Icon name={icon} size={24} color={String(color)} /> }} />
      ))}
    </Tabs>
  );
}
