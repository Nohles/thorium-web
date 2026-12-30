"use client";

import { useEffect } from "react";

import { useNavigator } from "@/core/Navigator";
import { useAppDispatch, useAppSelector } from "@/lib/hooks";
import { setSleepTimerRemainingSeconds } from "@/lib/playerReducer";

/** Counts the sleep timer down while the audiobook plays, then pauses it. */
export const useSleepTimerCountdown = () => {
  const remainingSeconds = useAppSelector(state => state.player.sleepTimer.remainingSeconds);
  const playerStatus = useAppSelector(state => state.player.status);
  const { pause } = useNavigator().media;
  const dispatch = useAppDispatch();

  useEffect(() => {
    if (remainingSeconds === null) return;
    if (remainingSeconds <= 0) {
      pause();
      dispatch(setSleepTimerRemainingSeconds(null));
      return;
    }
    if (playerStatus !== "playing") return;
    const id = setTimeout(() => {
      dispatch(setSleepTimerRemainingSeconds(remainingSeconds - 1));
    }, 1000);
    return () => clearTimeout(id);
  }, [remainingSeconds, playerStatus, pause, dispatch]);
};
