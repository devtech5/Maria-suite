/** Comme `jsx-runtime.ts`, pour le serveur de développement. */
import * as React from "react/jsx-dev-runtime";

import { proprietesTraduites } from "./proprietes";

export type { JSX } from "react/jsx-dev-runtime";
export const Fragment = React.Fragment;

export const jsxDEV: typeof React.jsxDEV = (type, props, cle, statique, source, soi) =>
  React.jsxDEV(type, proprietesTraduites(type, props as never), cle, statique, source, soi);
