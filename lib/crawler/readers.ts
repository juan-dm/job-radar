/**
 * Every job-board system we can read, by the name used in the
 * `companies.ats` column. The crawler looks a company's reader up here.
 */
import { ashby } from "./ashby";
import { greenhouse } from "./greenhouse";
import { lever } from "./lever";
import { personio } from "./personio";
import { recruitee } from "./recruitee";
import { smartrecruiters } from "./smartrecruiters";
import { teamtailor } from "./teamtailor";
import type { Reader } from "./types";
import { workable } from "./workable";

export const READERS: Record<string, Reader> = {
  greenhouse,
  lever,
  ashby,
  workable,
  smartrecruiters,
  personio,
  recruitee,
  teamtailor,
};
