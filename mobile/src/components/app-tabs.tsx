import { NativeTabs } from "expo-router/native-tabs";

import { Palette } from "@/constants/palette";

// The five tabs, on the platform's own tab bar. Each has its own icon: an SF Symbol on iOS (`sf`)
// and a Material Symbol on Android (`md`), filled when the tab is selected.
// Before iOS 26 the bar stays solid in the page's colour, with no line on top, instead of turning
// see-through whenever a page is scrolled to its end. On iOS 26 and later the system draws its own
// floating glass bar, and these two settings do nothing.
export default function AppTabs() {
  return (
    <NativeTabs
      backgroundColor={Palette.pageBackground}
      disableTransparentOnScrollEdge
      shadowColor="transparent"
      indicatorColor={Palette.selectedGreen}
      tintColor={Palette.deepGreen}
      labelStyle={{ selected: { color: Palette.forest } }}
    >
      <NativeTabs.Trigger name="home">
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: "house", selected: "house.fill" }} md="home" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="gardens">
        <NativeTabs.Trigger.Label>Gardens</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: "leaf", selected: "leaf.fill" }} md="yard" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="statistics">
        <NativeTabs.Trigger.Label>Statistics</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: "chart.bar", selected: "chart.bar.fill" }}
          md="bar_chart"
        />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="organizations">
        <NativeTabs.Trigger.Label>Organizations</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: "person.3", selected: "person.3.fill" }}
          md="groups"
        />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="profile">
        <NativeTabs.Trigger.Label>Profile</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: "person.crop.circle", selected: "person.crop.circle.fill" }}
          md="account_circle"
        />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
