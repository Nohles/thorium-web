"use client";

import CastIcon from "./assets/icons/cast.svg";
import CastConnectedIcon from "./assets/icons/cast_connected.svg";
import CastWarningIcon from "./assets/icons/cast_warning.svg";

import { ThAudioActionKeys } from "@/preferences/models";
import { StatefulActionIcon } from "../../../Actions/Triggers/StatefulActionIcon";
import { StatefulOverflowMenuItem } from "../../../Actions/Triggers/StatefulOverflowMenuItem";
import { StatefulActionTriggerProps } from "../../../Actions/models/actions";
import { ThActionsTriggerVariant } from "@/core/Components/Actions/ThActionsBar";

import { useAudioPreferences } from "@/preferences/hooks/useAudioPreferences";
import { useI18n } from "@/i18n/useI18n";
import { useRemotePlayback } from "../../Hooks/useRemotePlayback";

export const StatefulAudioRemotePlaybackTrigger = ({ variant }: StatefulActionTriggerProps) => {
  const { t } = useI18n();
  const { preferences } = useAudioPreferences();
  const { isAvailable, state: remotePlaybackState, prompt: handlePress } = useRemotePlayback();

  if (!isAvailable) return null;

  const isConnected = remotePlaybackState === "connected" || remotePlaybackState === "connecting";
  const isError = remotePlaybackState === "error";
  const Icon = isError ? CastWarningIcon : isConnected ? CastConnectedIcon : CastIcon;

  const token = preferences.actions.secondary.keys[ThAudioActionKeys.remotePlayback];
  const label = isConnected
    ? t("audio.remotePlayback.connected")
    : t("audio.remotePlayback.trigger");

  return (
    <>
      { (variant && variant === ThActionsTriggerVariant.menu)
        ? <StatefulOverflowMenuItem
            label={ label }
            SVGIcon={ Icon }
            shortcut={ token?.shortcut ?? null }
            id={ ThAudioActionKeys.remotePlayback }
            isDisabled={ isError }
            onAction={ handlePress }
          />
        : <StatefulActionIcon
            visibility={ token?.visibility }
            tooltipLabel={ label }
            placement="bottom"
            aria-label={ label }
            isDisabled={ isError }
            onPress={ handlePress }
          >
            <Icon aria-hidden="true" focusable="false" />
          </StatefulActionIcon>
      }
    </>
  );
};
