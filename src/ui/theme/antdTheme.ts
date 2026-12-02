import type { ThemeConfig } from 'antd';
import { tokens } from './tokens';

export const antdTheme: ThemeConfig = {
  token: {
    colorPrimary: tokens.color.primary,
    colorLink: tokens.color.primary,
    borderRadius: tokens.radius.md,
    borderRadiusLG: tokens.radius.lg,
    fontFamily: tokens.font.ar,
    colorBgLayout: tokens.color.bg,
    colorBgContainer: tokens.color.surface,
    colorText: tokens.color.text,
    colorTextSecondary: tokens.color.textSecondary,
    controlHeight: 40,
  },
  components: {
    Layout: {
      siderBg: tokens.color.sidebar,
      headerBg: tokens.color.surface,
      bodyBg: tokens.color.bg,
    },
    Menu: {
      darkItemBg: tokens.color.sidebar,
      darkSubMenuItemBg: tokens.color.sidebar,
      itemBorderRadius: tokens.radius.sm,
    },
    Card: {
      paddingLG: 20,
    },
    Table: {
      headerBg: '#eef0f9',
      headerColor: tokens.color.primary,
      rowHoverBg: '#f6f7fc',
    },
    Button: {
      controlHeight: 40,
      controlHeightLG: 46,
    },
    Tag: {
      borderRadiusSM: 99,
    },
  },
};
