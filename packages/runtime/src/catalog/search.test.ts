import { describe, expect, it } from "vitest";

import { listAssets, searchAssets } from "./catalog.js";
import { ABBREVIATIONS } from "./search.js";

const top = (query: string, provider: "aws" | "azure" | "gcp" | "all" = "all", count = 1) =>
  searchAssets(query, provider)
    .slice(0, count)
    .map((entry) => entry.name);

describe("catalog search", () => {
  it.each([
    ["sqs", "aws", "Simple Queue Service"],
    ["SNS", "aws", "Simple Notification Service"],
    ["ses", "aws", "Simple Email Service"],
    ["s3", "aws", "S3"],
    ["ebs", "aws", "Elastic Block Store"],
    ["kms", "aws", "Key Management Service"],
    ["alb", "aws", "ELB Application Load Balancer"],
    ["nlb", "aws", "ELB Network Load Balancer"],
    ["ddb", "aws", "DynamoDB"],
    ["r53", "aws", "Route 53"],
    ["route53", "aws", "Route 53"],
    ["igw", "aws", "VPC Internet Gateway"],
    ["tgw", "aws", "Transit Gateway"],
    ["acm", "aws", "Certificate Manager"],
    ["ssm", "aws", "Systems Manager"],
    ["mwaa", "aws", "Managed Workflows for Apache Airflow"],
    ["aks", "azure", "Kubernetes Services"],
    ["nsg", "azure", "Network Security Groups"],
    ["vmss", "azure", "VM Scale Sets"],
    ["apim", "azure", "API Management Services"],
    ["bq", "gcp", "BigQuery"],
    ["gcs", "gcp", "Cloud Storage"],
    ["gce", "gcp", "Compute Engine"],
    ["pubsub", "gcp", "Pub/Sub"],
  ] as const)("finds %s in %s", (query, provider, expected) => {
    expect(top(query, provider)).toEqual([expected]);
  });

  it("lists a service before its sub-resources", () => {
    expect(top("sqs", "all", 3)).toEqual([
      "Simple Queue Service",
      "Simple Queue Service Queue",
      "Simple Queue Service Message",
    ]);
  });

  it("combines an abbreviation with a provider or resource words", () => {
    expect(top("aws sqs")).toEqual(["Simple Queue Service"]);
    expect(top("sns topic")).toEqual(["Simple Notification Service Topic"]);
  });

  it("does not match short abbreviations in the middle of unrelated words", () => {
    // "ses" is inside "Databases", "alb" is not part of any other word the user means.
    for (const entry of searchAssets("ses", "aws")) expect(entry.name).toMatch(/\bSimple Email Service|\bSES/i);
  });

  it("keeps matching full names, partial words, and categories", () => {
    expect(top("simple queue", "aws")).toEqual(["Simple Queue Service"]);
    expect(top("lambda", "aws")).toEqual(["Lambda"]);
    expect(searchAssets("dynam", "aws")[0]?.name).toBe("DynamoDB");
    expect(searchAssets("databases", "aws").length).toBeGreaterThan(10);
    expect(searchAssets("no-such-service-xyz")).toEqual([]);
  });

  it("only defines abbreviations for services in the catalog", () => {
    const normalize = (value: string) =>
      value
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim();
    for (const [provider, rules] of Object.entries(ABBREVIATIONS)) {
      const names = new Set(listAssets(provider as "aws" | "azure" | "gcp").map((entry) => normalize(entry.name)));
      const unknown = rules
        .map(([name]) => normalize(name))
        .filter((rule) => ![...names].some((name) => name === rule || name.startsWith(`${rule} `)));
      expect(unknown, provider).toEqual([]);
    }
  });
});
