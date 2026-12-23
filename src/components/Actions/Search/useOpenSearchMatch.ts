"use client";

import { useCallback } from "react";
import { useNavigator } from "@/core/Navigator";
import { useAppDispatch, useAppSelector } from "@/lib/hooks";
import { setActionOpen } from "@/lib/actionsReducer";
import { setImmersive, setUserNavigated } from "@/lib/readerReducer";
import { ThActionsKeys } from "@/preferences/models";
import { useReaderNavigation } from "../../Reader/ReaderNavigationContext";
import { usePublicationSearchSession } from "./PublicationSearchProvider";

/** Opens or closes the search panel of the current reader. */
export function useSetSearchOpen() {
  const profile = useAppSelector((state) => state.reader.profile);
  const dispatch = useAppDispatch();
  return useCallback((isOpen: boolean) => {
    if (profile) dispatch(setActionOpen({ key: ThActionsKeys.search, isOpen, profile }));
  }, [dispatch, profile]);
}

/**
 * Brings a match on screen and marks it. A match that cannot be opened sends
 * the reader back to the panel, which says so.
 */
export function useOpenSearchMatch() {
  const { unified } = useNavigator();
  const { search: host } = useReaderNavigation();
  const session = usePublicationSearchSession();
  const reducedMotion = useAppSelector((state) => state.theming.prefersReducedMotion);
  const dispatch = useAppDispatch();
  const setSearchOpen = useSetSearchOpen();

  return useCallback(async (index: number) => {
    const locator = session?.locators[index];
    if (!session || !locator) return;
    const opened = host
      ? await host.go(locator)
      : await new Promise<boolean>((resolve) => unified.go(locator, !reducedMotion, resolve));
    session.setMatchMissing(!opened);
    if (opened) {
      session.setActiveIndex(index);
      dispatch(setImmersive(true));
      dispatch(setUserNavigated(true));
    }
    setSearchOpen(!opened);
  }, [dispatch, host, reducedMotion, session, setSearchOpen, unified]);
}
