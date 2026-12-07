// Table de traduction : [francais (cle), anglais, espagnol].
import type { Row } from "./types";
import { UI } from "./ui";
import { COUNTRY_NAMES } from "./countries";
import { ACCESS } from "./access";

export const MESSAGES: Row[] = [...UI, ...COUNTRY_NAMES, ...ACCESS];
