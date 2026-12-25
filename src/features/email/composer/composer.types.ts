export interface InsertToken {
  text: string;
  href?: string;
  seq: number;
}

export interface ShareTarget {
  dealId: string | null;
  personId: string | null;
}

export type ComposerContext =
  | { kind: "inbox"; threadId?: string }
  | { kind: "person"; personId: string }
  | {
      kind: "deal";
      dealId: string;
      defaultTo?: string;
      participantEmails?: string[];
      personId?: string;
      orgId?: string;
      dealTitle?: string;
      dealValue?: string;
      personFirstName?: string;
      personLastName?: string;
      personEmail?: string;
      orgName?: string;
    };
