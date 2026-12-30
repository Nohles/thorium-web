import { ThCollapsibility, ThCollapsibilityVisibility } from "@/core/Components/Actions/hooks/useCollapsibility";
import { BreakpointsMap } from "@/core/Hooks/useBreakpoints";
import { ThBreakpoints } from "./ui";
import type { KeyCombo } from "@readium/navigator-html-injectables";
import type { I18nValue } from "./i18n";

export interface ThShortcutConfig {
  keyCombos: KeyCombo[];
  label?: I18nValue<string>;
}

export const TEXT_INPUT_SELECTORS: string[] = [
  "input:not([type='button']):not([type='submit']):not([type='reset']):not([type='file']):not([type='checkbox']):not([type='radio'])",
  "textarea",
  "[contenteditable]"
];

export type ThBottomSheetDetent = "content-height" | "full-height";

export interface ThActionsTokens {
  visibility: ThCollapsibilityVisibility;
  /** Lower values collapse into the overflow menu first. Defaults to 0. */
  collapsePriority?: number;
  shortcut: ThShortcutConfig | null;
  sheet?: {
    defaultSheet: Exclude<ThSheetTypes, ThSheetTypes.dockedStart | ThSheetTypes.dockedEnd | ThSheetTypes.compactPopover>;
    breakpoints: BreakpointsMap<Exclude<ThSheetTypes, ThSheetTypes.compactPopover>>;
  };
  docked?: ThActionsDockedPref;
  snapped?: ThActionsSnappedPref;
}

export interface ThAudioActionsTokens {
  visibility: ThCollapsibilityVisibility;
  shortcut: ThShortcutConfig | null;
  sheet?: {
    defaultSheet: Exclude<ThSheetTypes, ThSheetTypes.dockedStart | ThSheetTypes.dockedEnd | ThSheetTypes.popover>;
    breakpoints: BreakpointsMap<Exclude<ThSheetTypes, ThSheetTypes.popover>>;
  };
  docked?: ThActionsDockedPref;
  snapped?: ThActionsSnappedPref;
}

export interface ThActionsDockedPref {
  dockable: ThDockingTypes,
  dragIndicator?: boolean,
  width?: number,
  minWidth?: number,
  maxWidth?: number
}

export interface ThActionsSnappedPref {
  scrim?: boolean | string;
  maxWidth?: number | null;
  maxHeight?: number | ThBottomSheetDetent;
  peekHeight?: number | ThBottomSheetDetent;
  minHeight?: number | ThBottomSheetDetent;
}

export interface ThDockingPref<T extends string> {
  displayOrder: T[];
  collapse: ThCollapsibility;
  dock: BreakpointsMap<ThDockingTypes> | boolean;
  keys: {
    [key in T]: Pick<ThActionsTokens, "visibility" | "shortcut">;
  }
};

export enum ThActionsKeys {
  dictionary = "dictionary",
  fullscreen = "fullscreen",
  jumpToPosition = "jumpToPosition",
  search = "search",
  settings = "settings",
  toc = "toc"
}

export enum ThDockingKeys {
  start = "dockingStart",
  end = "dockingEnd",
  transient = "dockingTransient"
}

export enum ThDockingTypes {
  none = "none",
  both = "both",
  start = "start",
  end = "end"
}

export enum ThSheetTypes {
  popover = "popover",
  compactPopover = "compactPopover",
  modal = "modal",
  fullscreen = "fullscreen",
  dockedStart = "docked start",
  dockedEnd = "docked end",
  bottomSheet = "bottomSheet"
}

export enum ThSheetHeaderVariant {
  close = "close",
  previous = "previous"
}

export const defaultActionKeysObject: ThActionsTokens = {
  visibility: ThCollapsibilityVisibility.partially,
  shortcut: null
};

export const defaultSettingsAction: ThActionsTokens = {
  // Primary reader controls: never collapsed into the overflow menu.
  visibility: ThCollapsibilityVisibility.always,
  shortcut: {
    label: "P",
    keyCombos: [{ keyCode: 80, shift: true, alt: true, suppressOnInteractiveElement: TEXT_INPUT_SELECTORS }]
  },
  sheet: {
    defaultSheet: ThSheetTypes.popover,
    breakpoints: {
      [ThBreakpoints.compact]: ThSheetTypes.bottomSheet
    }
  },
  docked: {
    dockable: ThDockingTypes.both,
    dragIndicator: false,
    // Docking opens at the smallest width, so that is the one to design for.
    width: 388,
    minWidth: 372,
    maxWidth: 480
  },
  snapped: {
    scrim: true,
    peekHeight: 50,
    minHeight: 30,
    maxHeight: 100
  }
};

export const defaultFullscreenAction: ThActionsTokens = {
  visibility: ThCollapsibilityVisibility.partially,
  // Gives up its slot after Search and before Dictionary. Hosts can slot their
  // own header items around these.
  collapsePriority: -2,
  shortcut: null
}

export const defaultDictionaryAction: ThActionsTokens = {
  visibility: ThCollapsibilityVisibility.partially,
  shortcut: {
    label: "D",
    keyCombos: [{ keyCode: 68, shift: true, alt: true, suppressOnInteractiveElement: TEXT_INPUT_SELECTORS }]
  },
  sheet: {
    defaultSheet: ThSheetTypes.popover,
    breakpoints: {
      [ThBreakpoints.compact]: ThSheetTypes.fullscreen,
      [ThBreakpoints.medium]: ThSheetTypes.fullscreen
    }
  },
  docked: {
    dockable: ThDockingTypes.both,
    dragIndicator: false,
    width: 390,
    minWidth: 320,
    maxWidth: 450
  }
}

export const defaultTocAction: ThActionsTokens = {
  // Primary reader controls: never collapsed into the overflow menu.
  visibility: ThCollapsibilityVisibility.always,
  shortcut: {
    label: "T",
    keyCombos: [{ keyCode: 84, shift: true, alt: true, suppressOnInteractiveElement: TEXT_INPUT_SELECTORS }]
  },
  sheet: {
    defaultSheet: ThSheetTypes.popover,
    breakpoints: {
      [ThBreakpoints.compact]: ThSheetTypes.fullscreen,
      [ThBreakpoints.medium]: ThSheetTypes.fullscreen
    }
  },
  docked: {
    dockable: ThDockingTypes.both,
    dragIndicator: false,
    width: 360,
    minWidth: 320,
    maxWidth: 450
  }
}

export const defaultSearchAction: ThActionsTokens = {
  visibility: ThCollapsibilityVisibility.partially,
  // First built-in action to move into the More menu when the header runs short.
  collapsePriority: -3,
  shortcut: {
    label: "F",
    keyCombos: [
      { keyCode: 70, meta: true, suppressOnInteractiveElement: TEXT_INPUT_SELECTORS },
      { keyCode: 70, ctrl: true, suppressOnInteractiveElement: TEXT_INPUT_SELECTORS }
    ]
  },
  sheet: {
    defaultSheet: ThSheetTypes.popover,
    breakpoints: {
      [ThBreakpoints.compact]: ThSheetTypes.fullscreen,
      [ThBreakpoints.medium]: ThSheetTypes.fullscreen
    }
  },
  docked: {
    dockable: ThDockingTypes.both,
    dragIndicator: false,
    width: 420,
    minWidth: 340,
    maxWidth: 560
  }
}

export const defaultJumpToPositionAction: ThActionsTokens = {
  visibility: ThCollapsibilityVisibility.overflow,
  shortcut: {
    label: "J",
    keyCombos: [{ keyCode: 74, shift: true, alt: true, suppressOnInteractiveElement: TEXT_INPUT_SELECTORS }]
  },
  sheet: {
    defaultSheet: ThSheetTypes.popover,
    breakpoints: {
      [ThBreakpoints.compact]: ThSheetTypes.bottomSheet
    }
  },
  docked: {
    dockable: ThDockingTypes.none
  },
  snapped: {
    scrim: true,
    minHeight: "content-height"
  }
}
