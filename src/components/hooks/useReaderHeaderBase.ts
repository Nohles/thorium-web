"use client";

import { useCallback, useEffect, useMemo, useRef, HTMLAttributes } from "react";

import { ThActionsKeys } from "@/preferences/models";

import { ThActionEntry } from "@/core/Components/Actions/ThActionsBar";
import { usePlugins } from "../Plugins/PluginProvider";
import { useActions } from "@/core/Components";
import { useI18n } from "@/i18n/useI18n";
import { useFocusWithin } from "react-aria";

import { setHovering } from "@/lib/readerReducer";
import { useAppDispatch, useAppSelector } from "@/lib/hooks";
import { useIsScroll } from "@/hooks";
import { useNavigator } from "@/core/Navigator";

import { useReaderNavigation } from "../Reader/ReaderNavigationContext";
import { arrangeHeaderItems, headerLayoutKeys } from "../Reader/headerLayout";
import { getHeaderActionItemTrigger } from "../Actions/HeaderActionItem/StatefulHeaderActionItemTrigger";
import { CollapsiblePref, ThCollapsibilityVisibility } from "@/core/Components/Actions/hooks/useCollapsibility";

import { isPositionsListValid } from "../Actions/JumpToPosition/helpers/utils";
import { isIOSish } from "@/core/Helpers/getPlatform";

export const useReaderHeaderBase = (actionKeys: string[]) => {
  const headerRef = useRef<HTMLDivElement>(null);
  const { t } = useI18n();
  const { actionsComponentsMap } = usePlugins();
  const { publication } = useNavigator();
  const { headerActionItems, headerLayout, search } = useReaderNavigation();

  const overflowMap = useAppSelector(state => state.actions.overflow);
  const isScroll = useIsScroll();
  const isImmersive = useAppSelector(state => state.reader.isImmersive);
  const isHovering = useAppSelector(state => state.reader.isHovering);
  const hasScrollAffordance = useAppSelector(state => state.reader.hasScrollAffordance);
  const positionsList = useAppSelector(state => state.publication.positionsList);
  const profile = useAppSelector(state => state.reader.profile);

  const profileActionsMap = useAppSelector(state => profile ? state.actions.keys[profile] : undefined);
  const mergedActionsMap = useMemo(() => ({ ...profileActionsMap, ...overflowMap }), [profileActionsMap, overflowMap]);
  const actions = useActions(mergedActionsMap);
  const dispatch = useAppDispatch();

  const { focusWithinProps } = useFocusWithin({
    onFocusWithin() {
      dispatch(setHovering(true));
    },
    onBlurWithin() {
      if (actions.everyOpenDocked()) {
        dispatch(setHovering(false));
      }
    }
  });

  const setHover = () => {
    if (!hasScrollAffordance && actions.everyOpenDocked()) {
      dispatch(setHovering(true));
    }
  };

  const removeHover = () => {
    if (!hasScrollAffordance && actions.everyOpenDocked()) {
      dispatch(setHovering(false));
    }
  };

  const listActionItems = useCallback(() => {
    const actionsItems: ThActionEntry<string>[] = [];

    headerActionItems?.forEach((item) => {
      actionsItems.push({ Trigger: getHeaderActionItemTrigger(item.id), key: item.id });
    });

    if (actionsComponentsMap && Object.keys(actionsComponentsMap).length > 0) {
      actionKeys.forEach((key) => {
        if (actionsComponentsMap[key]) {
          actionsItems.push({
            Trigger: actionsComponentsMap[key].Trigger,
            Target: actionsComponentsMap[key].Target,
            key: key
          });
        } else {
          console.warn(`Action key "${ key }" not found in the plugin registry while present in preferences.`);
        }
      });
    }

    const available = actionsItems.filter(item => {
      if (headerActionItems?.some((entry) => entry.id === item.key)) return true;
      if (item.key === ThActionsKeys.jumpToPosition) {
        return isPositionsListValid(positionsList);
      }
      if (item.key === ThActionsKeys.search) {
        return Boolean(search ?? publication?.linkWithRel("search"));
      }
      if (item.key === ThActionsKeys.fullscreen) {
        return document.fullscreenEnabled && !isIOSish();
      }
      return true;
    });
    return headerLayout ? arrangeHeaderItems(available, headerLayout) : available;
  }, [actionKeys, actionsComponentsMap, positionsList, publication, headerActionItems, headerLayout, search]);

  /** Adds collapsibility entries for host header items and the host's layout so the bar can triage them. */
  const withHeaderActionItemPrefs = useCallback(<T extends CollapsiblePref>(prefs: T): T => {
    if (!headerActionItems?.length && !headerLayout) return prefs;
    const keys = { ...prefs.keys };
    headerActionItems?.forEach((item) => {
      keys[item.id] = {
        visibility: item.visibility ?? ThCollapsibilityVisibility.always,
        collapsePriority: item.collapsePriority,
      };
    });
    return { ...prefs, keys: headerLayout ? headerLayoutKeys(keys, headerLayout) : keys };
  }, [headerActionItems, headerLayout]);

  useEffect(() => {
    if (isImmersive) {
      const focusElement = document.activeElement;
      if (focusElement && headerRef.current?.contains(focusElement)) {
        (focusElement as HTMLElement).blur();
      }
    }
  }, [isImmersive]);

  return {
    headerRef,
    focusWithinProps: focusWithinProps as HTMLAttributes<HTMLElement>,
    setHover,
    removeHover,
    listActionItems,
    withHeaderActionItemPrefs,
    isImmersive,
    isHovering,
    isScroll,
    t,
  };
};
