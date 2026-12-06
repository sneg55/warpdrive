import { describe, expect, it } from "vitest";
import type { CustomFieldDef } from "@/types/customFields";
import { eligibleFields } from "./eligibleFields";
import { suggestColumns } from "./suggestColumns";

const def = (key: string, name: string): CustomFieldDef => ({
  id: key,
  targetEntity: "deal",
  type: "text",
  name,
  key,
  options: [],
  isRequired: false,
  isImportant: false,
  showInAddForm: false,
  order: 0,
  archivedAt: null,
});

const un = { entity: "deal", field: "", isCustom: false, key: "" };

describe("suggestColumns pipedrive", () => {
  const eligible = eligibleFields("deal", "pipedrive");

  it("maps synonyms and routes a prefix to its entity group", () => {
    const out = suggestColumns(
      ["Deal - Title", "Deal - ID", "Person - Name", "Organization - Name", "Deal - Won time"],
      "deal",
      "pipedrive",
      eligible,
    );
    expect(out["Deal - Title"]).toMatchObject({ entity: "deal", field: "title" });
    expect(out["Deal - ID"]).toMatchObject({ entity: "deal", field: "pipedriveId" });
    expect(out["Person - Name"]).toMatchObject({ entity: "person", field: "name" });
    expect(out["Organization - Name"]).toMatchObject({ entity: "organization", field: "name" });
    expect(out["Deal - Won time"]).toMatchObject({ entity: "deal", field: "wonTime" });
  });

  it("is case and whitespace insensitive", () => {
    const out = suggestColumns(["  deal  -   LOST   reason "], "deal", "pipedrive", eligible);
    expect(out["  deal  -   LOST   reason "]).toMatchObject({ field: "lostReason" });
  });

  it("maps unprefixed headers against the primary entity and cross synonyms", () => {
    const out = suggestColumns(
      ["Title", "Organization", "Contact person"],
      "deal",
      "pipedrive",
      eligible,
    );
    expect(out.Title).toMatchObject({ entity: "deal", field: "title" });
    expect(out.Organization).toMatchObject({ entity: "organization", field: "name" });
    expect(out["Contact person"]).toMatchObject({ entity: "person", field: "name" });
  });

  it("maps Pipedrive ID columns onto the linked person and organization groups", () => {
    const out = suggestColumns(
      ["Contact person ID", "Organization ID"],
      "deal",
      "pipedrive",
      eligible,
    );
    expect(out["Contact person ID"]).toMatchObject({ entity: "person", field: "pipedriveId" });
    expect(out["Organization ID"]).toMatchObject({ entity: "organization", field: "pipedriveId" });
  });

  it("maps Deal created onto the deal created date, bare and prefixed", () => {
    const bare = suggestColumns(["Deal created"], "deal", "pipedrive", eligible);
    expect(bare["Deal created"]).toMatchObject({ entity: "deal", field: "createdAt" });
    const prefixed = suggestColumns(["Deal - Deal created"], "deal", "pipedrive", eligible);
    expect(prefixed["Deal - Deal created"]).toMatchObject({ entity: "deal", field: "createdAt" });
  });

  it("leaves an unsupported entity prefix unmapped", () => {
    const out = suggestColumns(["Lead - Title"], "deal", "pipedrive", eligible);
    expect(out["Lead - Title"]).toEqual(un);
  });

  it("leaves a prefix for an entity the target cannot write unmapped", () => {
    const out = suggestColumns(["Activity - Subject"], "deal", "pipedrive", eligible);
    expect(out["Activity - Subject"]).toEqual(un);
  });

  it("falls back to the standard label inside the prefixed entity", () => {
    const out = suggestColumns(
      ["Deal - Pipeline", "Deal - Expected close date"],
      "deal",
      "pipedrive",
      eligible,
    );
    expect(out["Deal - Pipeline"]).toMatchObject({ field: "pipeline" });
    expect(out["Deal - Expected close date"]).toMatchObject({ field: "expectedCloseDate" });
  });

  it("maps a primary custom field by label", () => {
    const out = suggestColumns(["Deal - Region"], "deal", "pipedrive", eligible, [
      def("region", "Region"),
    ]);
    expect(out["Deal - Region"]).toMatchObject({ isCustom: true, key: "region" });
  });

  it("maps activity and note headers", () => {
    const act = suggestColumns(
      [
        "Activity - Subject",
        "Activity - Type",
        "Activity - Due date",
        "Activity - Assigned to user",
        "Activity - Deal ID",
      ],
      "activity",
      "pipedrive",
      eligibleFields("activity", "pipedrive"),
    );
    expect(act["Activity - Subject"]).toMatchObject({ entity: "activity", field: "subject" });
    expect(act["Activity - Type"]).toMatchObject({ field: "typeKey" });
    expect(act["Activity - Due date"]).toMatchObject({ field: "dueAt" });
    expect(act["Activity - Assigned to user"]).toMatchObject({ field: "assignee" });
    expect(act["Activity - Deal ID"]).toMatchObject({ field: "dealPipedriveId" });
    const note = suggestColumns(
      ["Note - Content", "Note - Deal ID"],
      "note",
      "pipedrive",
      eligibleFields("note", "pipedrive"),
    );
    expect(note["Note - Content"]).toMatchObject({ entity: "note", field: "body" });
    expect(note["Note - Deal ID"]).toMatchObject({ field: "dealPipedriveId" });
  });

  it("maps a field at most once, first header wins", () => {
    const out = suggestColumns(["Deal - Label", "Deal - Labels"], "deal", "pipedrive", eligible);
    expect(out["Deal - Label"]).toMatchObject({ field: "labels" });
    expect(out["Deal - Labels"]).toEqual(un);
  });

  it("never suggests a hidden field", () => {
    const out = suggestColumns(
      ["Deal - Value"],
      "deal",
      "pipedrive",
      eligibleFields("deal", "pipedrive", { deal: new Set(["value"]) }),
    );
    expect(out["Deal - Value"]).toEqual(un);
  });

  it("never suggests a note-only field under a side note", () => {
    const out = suggestColumns(
      ["Note - Deal ID"],
      "deal",
      "pipedrive",
      eligibleFields("deal", "pipedrive"),
    );
    expect(out["Note - Deal ID"]).toEqual(un);
  });
});

describe("suggestColumns pipedrive contact label headers", () => {
  it("maps only the plural Labels header; the singular Label column stays unmapped", () => {
    for (const target of ["person", "organization"] as const) {
      const out = suggestColumns(
        ["Labels", "Label"],
        target,
        "pipedrive",
        eligibleFields(target, "pipedrive"),
      );
      expect(out.Labels).toMatchObject({ entity: target, field: "labels" });
      expect(out.Label).toEqual({ ...un, entity: target });
    }
  });

  it("fills the labels from the singular Label header when no Labels column exists", () => {
    for (const target of ["person", "organization"] as const) {
      const out = suggestColumns(
        ["Label"],
        target,
        "pipedrive",
        eligibleFields(target, "pipedrive"),
      );
      expect(out.Label, target).toMatchObject({ entity: target, field: "labels" });
    }
  });

  it("prefers the plural Labels column over the singular Label in either column order", () => {
    for (const target of ["person", "organization"] as const) {
      for (const headers of [
        ["Labels", "Label"],
        ["Label", "Labels"],
      ] as const) {
        const out = suggestColumns(
          [...headers],
          target,
          "pipedrive",
          eligibleFields(target, "pipedrive"),
        );
        expect(out.Labels, target).toMatchObject({ entity: target, field: "labels" });
        expect(out.Label, target).toEqual({ ...un, entity: target });
      }
    }
  });

  it("fills a prefixed Label group field on a deal when no Labels column exists", () => {
    for (const [prefix, header] of [
      ["organization", "Organization - Label"],
      ["person", "Person - Label"],
    ] as const) {
      const out = suggestColumns(
        [header],
        "deal",
        "pipedrive",
        eligibleFields("deal", "pipedrive"),
      );
      expect(out[header], prefix).toMatchObject({ entity: prefix, field: "labels" });
    }
  });
});

describe("suggestColumns pipedrive hidden primary fields", () => {
  it("leaves a recognized header unmapped when its primary field is hidden, instead of giving it to the organization", () => {
    for (const target of ["person", "deal", "lead"] as const) {
      for (const [hiddenKey, header] of [
        ["label", "Labels"],
        ["owner", "Owner"],
      ] as const) {
        const eligible = eligibleFields(target, "pipedrive", { [target]: new Set([hiddenKey]) });
        const out = suggestColumns([header], target, "pipedrive", eligible);
        expect(out[header], `${target} ${header}`).toEqual({ ...un, entity: target });
      }
    }
  });

  it("maps a custom field whose name collides with an Object prototype key", () => {
    const out = suggestColumns(
      ["Constructor"],
      "deal",
      "pipedrive",
      eligibleFields("deal", "pipedrive"),
      [def("cf_ctor", "Constructor")],
    );
    expect(out.Constructor).toEqual({ entity: "deal", field: "", isCustom: true, key: "cf_ctor" });
  });

  it("still maps an organization-qualified Labels header when the primary Label is hidden", () => {
    const eligible = eligibleFields("deal", "pipedrive", { deal: new Set(["label"]) });
    const out = suggestColumns(["Organization - Labels"], "deal", "pipedrive", eligible);
    expect(out["Organization - Labels"]).toMatchObject({
      entity: "organization",
      field: "labels",
    });
  });
});

describe("suggestColumns pipedrive person contact columns", () => {
  const eligible = eligibleFields("person", "pipedrive");

  it("maps every Pipedrive phone and email column to its own label field", () => {
    const out = suggestColumns(
      [
        "Phone - Work",
        "Phone - Home",
        "Phone - Mobile",
        "Phone - Other",
        "Email - Work",
        "Email - Home",
        "Email - Other",
      ],
      "person",
      "pipedrive",
      eligible,
    );
    expect(out["Phone - Work"]).toMatchObject({ entity: "person", field: "phones.work" });
    expect(out["Phone - Home"]).toMatchObject({ field: "phones.home" });
    expect(out["Phone - Mobile"]).toMatchObject({ field: "phones.mobile" });
    expect(out["Phone - Other"]).toMatchObject({ field: "phones.other" });
    expect(out["Email - Work"]).toMatchObject({ field: "emails.work" });
    expect(out["Email - Home"]).toMatchObject({ field: "emails.home" });
    expect(out["Email - Other"]).toMatchObject({ field: "emails.other" });
  });

  it("maps a bare Email or Phone header to the work field", () => {
    const out = suggestColumns(["Email", "Phone"], "person", "pipedrive", eligible);
    expect(out.Email).toMatchObject({ field: "emails.work" });
    expect(out.Phone).toMatchObject({ field: "phones.work" });
  });
});

describe("suggestColumns pipedrive person organization link", () => {
  it("maps the person's Organization ID column to the organization Pipedrive ID", () => {
    const out = suggestColumns(
      ["Organization", "Organization ID"],
      "person",
      "pipedrive",
      eligibleFields("person", "pipedrive"),
    );
    expect(out.Organization).toMatchObject({ entity: "organization", field: "name" });
    expect(out["Organization ID"]).toMatchObject({ entity: "organization", field: "pipedriveId" });
  });

  it("routes a person-prefixed Organization ID on a deal onto the organization group", () => {
    const out = suggestColumns(
      ["Person - Organization ID"],
      "deal",
      "pipedrive",
      eligibleFields("deal", "pipedrive"),
    );
    expect(out["Person - Organization ID"]).toMatchObject({
      entity: "organization",
      field: "pipedriveId",
    });
  });
});

describe("suggestColumns pipedrive person group contacts on a deal", () => {
  const eligible = eligibleFields("deal", "pipedrive");

  it("routes prefixed person contact headers onto the person group", () => {
    const out = suggestColumns(
      ["Deal - Title", "Person - Name", "Person - Phone - Work", "Person - Email - Other"],
      "deal",
      "pipedrive",
      eligible,
    );
    expect(out["Person - Name"]).toMatchObject({ entity: "person", field: "name" });
    expect(out["Person - Phone - Work"]).toMatchObject({ entity: "person", field: "phones.work" });
    expect(out["Person - Email - Other"]).toMatchObject({
      entity: "person",
      field: "emails.other",
    });
  });
});

describe("suggestColumns csv", () => {
  const eligible = eligibleFields("person", "csv");

  it("matches standard labels, bare and qualified, primary entity first", () => {
    const out = suggestColumns(
      ["name", "Email: Work", "Phone: Mobile", "Organization[Name]", "Website / domain"],
      "person",
      "csv",
      eligible,
    );
    expect(out.name).toMatchObject({ entity: "person", field: "name" });
    expect(out["Email: Work"]).toMatchObject({ field: "emails.work" });
    expect(out["Phone: Mobile"]).toMatchObject({ field: "phones.mobile" });
    expect(out["Organization[Name]"]).toMatchObject({ entity: "organization", field: "name" });
    expect(out["Website / domain"]).toMatchObject({ entity: "organization", field: "domain" });
  });

  it("ignores synonyms and prefixes", () => {
    const out = suggestColumns(
      ["Person - Name", "Owner", "Organization"],
      "person",
      "csv",
      eligible,
    );
    expect(out["Person - Name"]).toEqual({ ...un, entity: "person" });
    expect(out.Owner).toEqual({ ...un, entity: "person" });
    expect(out.Organization).toEqual({ ...un, entity: "person" });
  });

  it("maps primary custom fields by label", () => {
    const out = suggestColumns(["linkedin handle"], "person", "csv", eligible, [
      { ...def("li", "LinkedIn Handle"), targetEntity: "person" },
    ]);
    expect(out["linkedin handle"]).toMatchObject({ isCustom: true, key: "li" });
  });
});

describe("suggestColumns duplicate matches", () => {
  it("leaves a second header unmapped when its matching destination is already claimed", () => {
    const out = suggestColumns(
      ["Deal - Title", "Title"],
      "deal",
      "pipedrive",
      eligibleFields("deal", "pipedrive"),
      [def("title_cf", "Title")],
    );
    expect(out["Deal - Title"]).toMatchObject({ field: "title" });
    expect(out.Title).toEqual(un);
  });
});

describe("suggestColumns pipedrive leads", () => {
  const eligible = eligibleFields("lead", "pipedrive");

  it("maps Lead - Title, Lead title and Lead - ID onto the lead group", () => {
    const out = suggestColumns(
      ["Lead - Title", "Lead - ID", "Lead - Owner", "Lead - Archived", "Person - Name"],
      "lead",
      "pipedrive",
      eligible,
    );
    expect(out["Lead - Title"]).toMatchObject({ entity: "lead", field: "title" });
    expect(out["Lead - ID"]).toMatchObject({ entity: "lead", field: "pipedriveId" });
    expect(out["Lead - Owner"]).toMatchObject({ entity: "lead", field: "owner" });
    expect(out["Lead - Archived"]).toMatchObject({ entity: "lead", field: "archived" });
    expect(out["Person - Name"]).toMatchObject({ entity: "person", field: "name" });
    const bare = suggestColumns(["Lead title", "Lead owner"], "lead", "pipedrive", eligible);
    expect(bare["Lead title"]).toMatchObject({ entity: "lead", field: "title" });
    expect(bare["Lead owner"]).toMatchObject({ entity: "lead", field: "owner" });
  });

  it("does not suggest the source channel for a Pipedrive batch", () => {
    const out = suggestColumns(
      ["Source channel", "Lead - Source channel"],
      "lead",
      "pipedrive",
      eligible,
    );
    for (const header of ["Source channel", "Lead - Source channel"]) {
      expect(out[header]).toEqual({ entity: "lead", field: "", isCustom: false, key: "" });
    }
  });

  it("maps Pipedrive ID columns onto the linked person and organization groups", () => {
    const out = suggestColumns(
      ["Contact person ID", "Organization ID"],
      "lead",
      "pipedrive",
      eligible,
    );
    expect(out["Contact person ID"]).toMatchObject({ entity: "person", field: "pipedriveId" });
    expect(out["Organization ID"]).toMatchObject({ entity: "organization", field: "pipedriveId" });
  });

  it("maps Lead created and Archive time onto the lead created and archived fields", () => {
    const bare = suggestColumns(["Lead created", "Archive time"], "lead", "pipedrive", eligible);
    expect(bare["Lead created"]).toMatchObject({ entity: "lead", field: "createdAt" });
    expect(bare["Archive time"]).toMatchObject({ entity: "lead", field: "archived" });

    const prefixed = suggestColumns(
      ["Lead - Lead created", "Lead - Archive time"],
      "lead",
      "pipedrive",
      eligible,
    );
    expect(prefixed["Lead - Lead created"]).toMatchObject({ entity: "lead", field: "createdAt" });
    expect(prefixed["Lead - Archive time"]).toMatchObject({ entity: "lead", field: "archived" });
  });
});

describe("suggestColumns pipedrive organization addresses", () => {
  const eligible = eligibleFields("organization", "pipedrive");
  const orgUn = { entity: "organization", field: "", isCustom: false, key: "" };

  it("maps Pipedrive house number and street/road name columns", () => {
    const out = suggestColumns(
      ["House number of Address", "Street/road name of Address"],
      "organization",
      "pipedrive",
      eligible,
    );
    expect(out["House number of Address"]).toMatchObject({
      entity: "organization",
      field: "address.houseNumber",
    });
    expect(out["Street/road name of Address"]).toMatchObject({
      entity: "organization",
      field: "address.street",
    });
  });

  it("maps the coordinate and locality columns onto the address leaves", () => {
    const out = suggestColumns(
      [
        "Latitude of Address",
        "Longitude of Address",
        "City/town/village/locality of Address",
        "Country of Address",
        "ZIP/Postal code of Address",
      ],
      "organization",
      "pipedrive",
      eligible,
    );
    expect(out["Latitude of Address"]).toMatchObject({ field: "address.lat" });
    expect(out["Longitude of Address"]).toMatchObject({ field: "address.lng" });
    expect(out["City/town/village/locality of Address"]).toMatchObject({ field: "address.city" });
    expect(out["Country of Address"]).toMatchObject({ field: "address.country" });
    expect(out["ZIP/Postal code of Address"]).toMatchObject({ field: "address.postal" });
  });

  it("maps state/county to the region leaf and leaves district/sublocality unmapped", () => {
    const out = suggestColumns(
      [
        "State/county of Address",
        "District/sublocality of Address",
        "City/town/village/locality of Address",
      ],
      "organization",
      "pipedrive",
      eligible,
    );
    expect(out["State/county of Address"]).toMatchObject({ field: "address.region" });
    expect(out["District/sublocality of Address"]).toEqual(orgUn);
    expect(out["City/town/village/locality of Address"]).toMatchObject({ field: "address.city" });
  });

  it("lets the first of the two region columns claim the region leaf", () => {
    const out = suggestColumns(
      ["State/county of Address", "Region of Address"],
      "organization",
      "pipedrive",
      eligible,
    );
    expect(out["State/county of Address"]).toMatchObject({ field: "address.region" });
    expect(out["Region of Address"]).toEqual(orgUn);
  });
});

describe("suggestColumns pipedrive organization firmographics", () => {
  it("maps the website, linkedin profile and employee count columns", () => {
    const out = suggestColumns(
      ["Website", "LinkedIn profile", "Number of employees"],
      "organization",
      "pipedrive",
      eligibleFields("organization", "pipedrive"),
    );
    expect(out.Website).toMatchObject({ entity: "organization", field: "domain" });
    expect(out["LinkedIn profile"]).toMatchObject({ field: "linkedinUrl" });
    expect(out["Number of employees"]).toMatchObject({ field: "employeeCount" });
  });
});

describe("suggestColumns pipedrive lead links", () => {
  it("maps lead headers on activity and note files", () => {
    for (const target of ["activity", "note"] as const) {
      const out = suggestColumns(
        ["Lead ID", "Lead title"],
        target,
        "pipedrive",
        eligibleFields(target, "pipedrive"),
      );
      expect(out["Lead ID"]).toMatchObject({ entity: target, field: "leadPipedriveId" });
      expect(out["Lead title"]).toMatchObject({ entity: target, field: "leadTitle" });
    }
  });

  it("maps the contact person headers onto the person link on activity and note files", () => {
    for (const target of ["activity", "note"] as const) {
      const out = suggestColumns(
        ["Contact person", "Contact person ID"],
        target,
        "pipedrive",
        eligibleFields(target, "pipedrive"),
      );
      expect(out["Contact person"], target).toMatchObject({ entity: target, field: "personName" });
      expect(out["Contact person ID"], target).toMatchObject({
        entity: target,
        field: "personPipedriveId",
      });
    }
    const prefixed = suggestColumns(
      ["Activity - Contact person ID"],
      "activity",
      "pipedrive",
      eligibleFields("activity", "pipedrive"),
    );
    expect(prefixed["Activity - Contact person ID"]).toMatchObject({
      entity: "activity",
      field: "personPipedriveId",
    });
  });
});

it("maps a bare Lead header to the lead title on an activity file", () => {
  const out = suggestColumns(
    ["Lead"],
    "activity",
    "pipedrive",
    eligibleFields("activity", "pipedrive"),
  );
  expect(out.Lead).toMatchObject({ entity: "activity", field: "leadTitle" });
});
