import {
  IconAlertTriangle, IconArrowRight, IconBarcode, IconBell, IconBuildingFactory2, IconCalendar, IconCamera,
  IconCheck, IconClipboardList, IconClock, IconDroplet, IconEdit, IconHome, IconList, IconMap, IconPackage,
  IconPhone, IconPlus, IconQrcode, IconScale, IconSearch, IconSettings, IconTool, IconTruck, IconUser,
  type Icon,
} from "@tabler/icons-react";

const ICONS: Record<string, Icon> = {
  truck: IconTruck, package: IconPackage, scale: IconScale, qrcode: IconQrcode, camera: IconCamera, map: IconMap,
  calendar: IconCalendar, clock: IconClock, user: IconUser, phone: IconPhone, list: IconList, search: IconSearch,
  bell: IconBell, check: IconCheck, alert: IconAlertTriangle, home: IconHome, settings: IconSettings,
  tool: IconTool, droplet: IconDroplet, factory: IconBuildingFactory2, clipboard: IconClipboardList,
  barcode: IconBarcode, edit: IconEdit, plus: IconPlus, arrow: IconArrowRight,
};

export function DvIcon({ name, size = 22 }: { name: string; size?: number }) {
  const Found = Object.hasOwn(ICONS, name) ? ICONS[name] : null;
  return Found ? <Found size={size} stroke={1.8} aria-hidden="true" /> : null;
}
