"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { useNavigator } from "@/core/Navigator";
import { useAudioPreferences } from "@/preferences/hooks/useAudioPreferences";
import { useAppDispatch, useAppSelector } from "@/lib/hooks";
import { setRemotePlaybackState } from "@/lib/playerReducer";

/** Playing on another device: whether the browser can, and the way to ask it. */
export const useRemotePlayback = () => {
  const { preferences } = useAudioPreferences();
  const dispatch = useAppDispatch();
  const state = useAppSelector(state => state.player.remotePlaybackState);
  const [isAvailable, setIsAvailable] = useState<boolean | null>(null);
  const watchIdRef = useRef<number | undefined>(undefined);

  const { remotePlayback } = useNavigator().media;

  useEffect(() => {
    if (!remotePlayback) return;

    remotePlayback.watchAvailability((available) => {
      setIsAvailable(available);
    }).then((id) => {
      watchIdRef.current = id;
    }).catch(() => {
      // API not supported or disableRemotePlayback is set — always show
      setIsAvailable(true);
    });

    return () => {
      if (watchIdRef.current !== undefined) {
        remotePlayback.cancelWatchAvailability(watchIdRef.current);
      }
    };
  }, [remotePlayback]);

  const prompt = useCallback(async () => {
    if (!remotePlayback) return;
    try {
      await remotePlayback.prompt();
    } catch (err: unknown) {
      if (err instanceof DOMException && (err.name === "AbortError" || err.name === "NotAllowedError")) return;
      dispatch(setRemotePlaybackState("error"));
    }
  }, [remotePlayback, dispatch]);

  return {
    isAvailable: Boolean(remotePlayback) && isAvailable !== false && !preferences.contentProtection?.disableRemotePlayback,
    state,
    prompt,
  };
};
