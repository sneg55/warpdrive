import type { DealStatus } from "@/constants/dealStatus";
import type { SearchMatchSource } from "@/constants/search";

export interface SearchMatch {
  source: SearchMatchSource;
  label: string;
  snippet: string;
}

export interface SearchResult {
  id: string;
  primary: string;
  secondary: string | null;
  match: SearchMatch | null;
}

export interface DealSearchResult extends SearchResult {
  status: DealStatus;
}

export interface SearchResults {
  deals: DealSearchResult[];
  people: SearchResult[];
  organizations: SearchResult[];
  leads: SearchResult[];
}
