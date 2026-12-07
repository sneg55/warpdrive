export interface DetailRow {
  label: string;
  value: string;
}

export interface ComposedEmail {
  subject: string;
  intro: string;
  rows: DetailRow[];
}
