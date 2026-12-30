/**
 * Fabrique des éléments JSX de l'application (`jsxImportSource`, tsconfig) :
 * celle de React, après traduction des textes. En français, les propriétés
 * passent telles quelles.
 */
import * as React from "react/jsx-runtime";

import { proprietesTraduites } from "./proprietes";

export type { JSX } from "react/jsx-runtime";
export const Fragment = React.Fragment;

export const jsx: typeof React.jsx = (type, props, cle) => React.jsx(type, proprietesTraduites(type, props as never), cle);
export const jsxs: typeof React.jsxs = (type, props, cle) => React.jsxs(type, proprietesTraduites(type, props as never), cle);
