// Table de traduction : [francais (cle), anglais, espagnol].
import type { Row } from "./types";
import { UI } from "./ui";
import { COUNTRY_NAMES } from "./countries";
import { ACCESS } from "./access";
import { LEGACY_COLORS } from "./legacy-colors";

export const MESSAGES: Row[] = [...UI, ...COUNTRY_NAMES, ...ACCESS, ...LEGACY_COLORS];
