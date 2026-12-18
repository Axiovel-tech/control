import ButtonBase, { type ButtonBaseProps } from '@mui/material/ButtonBase';
import clsx from 'clsx';
import createColor from 'color';
import type React from 'react';
import { forwardRef, useMemo } from 'react';

import { makeStyles } from '@skybrush/app-theme-mui';

const useStyles = makeStyles((theme) => ({
  icon: {
    fontSize: '48px',
  },
  root: {
    ...(theme.typography.button as any),
    borderRadius: theme.spacing(0.5),
    boxShadow: theme.shadows[2],
    boxSizing: 'border-box',
    flexDirection: 'column',
    textDecoration: 'none',
    transition: theme.transitions.create(['background-color', 'box-shadow'], {
      duration: theme.transitions.duration.short,
    }),
  },
}));

type ColoredButtonProps = ButtonBaseProps & {
  children: React.ReactNode;
  color: string;
  className?: string;
  dense?: boolean;
  icon?: React.ReactNode;

  /** Drawn over the button, e.g. the countdown of a two-click button */
  overlay?: React.ReactNode;
};

const ColoredButton = forwardRef<HTMLButtonElement, ColoredButtonProps>(
  (
    { children, className, color, dense = false, icon, overlay, ...rest },
    ref
  ) => {
    const parsedColor = useMemo(() => createColor(color), [color]);
    const classes = useStyles();

    return (
      <ButtonBase
        ref={ref}
        focusRipple
        className={clsx(classes.root, className)}
        sx={(theme) => ({
          backgroundColor: color,
          color: parsedColor.isLight()
            ? 'rgba(0, 0, 0, 0.87)'
            : 'rgba(255, 255, 255, 0.87)',
          padding: theme.spacing(1, dense ? 1 : 3),
          '&:hover': {
            backgroundColor: parsedColor.darken(0.16).string(),
            boxShadow: theme.shadows[4],
          },
        })}
        {...rest}
      >
        {icon && <div className={classes.icon}>{icon}</div>}
        <div>{children}</div>
        {overlay}
      </ButtonBase>
    );
  }
);

ColoredButton.displayName = 'ColoredButton';

export default ColoredButton;
