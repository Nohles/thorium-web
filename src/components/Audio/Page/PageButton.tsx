"use client";

import { useRef, type CSSProperties, type ReactNode, type Ref, type RefObject } from "react";

import { Button, Dialog, Popover, Tooltip, TooltipTrigger } from "react-aria-components";
import classNames from "classnames";

import styles from "./assets/styles/thorium-web.audioPage.module.css";

import { useAudioPage } from "./pageContext";

export interface PageButtonProps {
  label: string;
  children: ReactNode;
  onPress?: () => void;
  className?: string;
  tooltipPlacement?: "top" | "bottom";
  isDisabled?: boolean;
  /** Set for buttons that switch a panel on and off. */
  isPressed?: boolean;
  /** Set for buttons that open a menu. */
  isExpanded?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

export const PageButton = ({
  label, children, onPress, className, tooltipPlacement = "bottom", isDisabled, isPressed, isExpanded, ref,
}: PageButtonProps) => {
  const { palette } = useAudioPage();
  return (
    <TooltipTrigger delay={ 500 } closeDelay={ 0 }>
      <Button
        ref={ ref }
        aria-label={ label }
        aria-pressed={ isPressed }
        aria-expanded={ isExpanded }
        aria-haspopup={ isExpanded === undefined ? undefined : "dialog" }
        isDisabled={ isDisabled }
        onPress={ onPress }
        className={ classNames(styles.button, className) }
      >
        { children }
      </Button>
      <Tooltip className={ styles.tooltip } placement={ tooltipPlacement } offset={ 8 } style={ palette.vars as CSSProperties }>
        { label }
      </Tooltip>
    </TooltipTrigger>
  );
};

export interface PagePopoverProps {
  label: string;
  icon: ReactNode;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  children: ReactNode;
  placement?: "top" | "bottom end";
  buttonClassName?: string;
  className?: string;
  /** Positions the popover against this element instead of its button. */
  anchorRef?: RefObject<HTMLElement | null>;
}

/** A button and the small surface it opens, tinted from the page's theme. */
export const PagePopover = ({
  label, icon, isOpen, onOpenChange, children, placement = "top", buttonClassName, className, anchorRef,
}: PagePopoverProps) => {
  const { palette } = useAudioPage();
  const buttonRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <PageButton
        ref={ buttonRef }
        label={ label }
        isExpanded={ isOpen }
        onPress={ () => onOpenChange(!isOpen) }
        tooltipPlacement={ placement === "top" ? "top" : "bottom" }
        className={ buttonClassName }
      >
        { icon }
      </PageButton>
      <Popover
        triggerRef={ anchorRef ?? buttonRef }
        isOpen={ isOpen }
        onOpenChange={ onOpenChange }
        placement={ placement }
        offset={ 8 }
        containerPadding={ 10 }
        className={ classNames(styles.popover, className) }
        style={ palette.vars as CSSProperties }
        data-scheme={ palette.scheme }
      >
        <Dialog aria-label={ label } className={ styles.dialog }>
          { children }
        </Dialog>
      </Popover>
    </>
  );
};
