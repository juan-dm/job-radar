/**
 * Every job-board system we can read, by the name used in the
 * `companies.ats` column. The crawler looks a company's reader up here.
 */
import { ashby } from "./ashby";
import { greenhouse } from "./greenhouse";
import { lever } from "./lever";
import { personio } from "./personio";
import { recruitee } from "./recruitee";
import { teamtailor } from "./teamtailor";
import type { Reader } from "./types";
import { workable } from "./workable";

export const READERS: Record<string, Reader> = {
  greenhouse,
  lever,
  ashby,
  workable,
  personio,
  recruitee,
  teamtailor,
};

/**
 * Systems whose feed host's robots.txt keeps our bot out. Their readers
 * stay in the code (lib/crawler/smartrecruiters.ts), unused, in case that
 * changes; neither the crawler nor check-boards calls them.
 */
export const BLOCKED_BY_ROBOTS: Record<string, string> = {
  smartrecruiters:
    "api.smartrecruiters.com/robots.txt disallows every bot except LinkedInBot (checked 16 Dec 2026)",
};
