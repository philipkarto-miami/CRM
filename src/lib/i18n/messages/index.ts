// Table de traduction : [francais (cle), anglais, espagnol].
import type { Row } from "./types";
import { UI } from "./ui";
import { COUNTRY_NAMES } from "./countries";

export const MESSAGES: Row[] = [...UI, ...COUNTRY_NAMES];
