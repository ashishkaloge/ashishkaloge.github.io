import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { test } from "node:test";

const guard = createRequire(import.meta.url)("../_landing/js/vendor/agent-cost-guard.js");

// The shell cases of agent-cost-guard 0.1.2 (fixtures/shell-cases.json), each one run through the
// published command line program. Every command that goes ahead printed the ALLOWED text. The others end
// with the start of the SHA-256 of the text they printed.
const ALLOWED = [
  "Agent Cost Guard",
  "Decision: ALLOW",
  "",
  "Reason:",
  "No cost-bearing action matched this cost policy. This is not a general security approval.",
  "",
  "Reason code: cost.no-match",
];
const GO_AHEAD = [
  "aws ec2 describe-instances --filters Name=instance-state-name,Values=running",
  "aws ec2 run-instances --help",
  'echo "aws ec2 run-instances"',
  "aws ec2 describe-snapshots --owner-ids self",
  "aws rds describe-db-instances",
  "aws rds modify-db-instance --db-instance-identifier prod --no-multi-az",
  "aws s3 ls s3://demo-bucket",
  "aws ec2 terminate-instances --instance-ids i-0abc123",
  "terraform plan -out saved.plan",
  "terraform validate",
  "terraform destroy -auto-approve",
  "wrangler deploy --dry-run --outdir dist",
  "wrangler dev",
  "wrangler d1 list",
  "wrangler r2 bucket list",
  "wrangler d1 delete my-db",
  "git add .",
  "npm upgrade",
  "dbtool backup restore --database prod",
  "kubectl scale deployment web --replicas=1",
  "kubectl get pods -A",
  "MY_TOKEN=abc123 aws ec2 describe-instances",
  "aws ec2 describe-instances | jq '.Reservations'",
  "",
  "    \t  ",
  "# aws ec2 run-instances --instance-type t3.large",
];
const STOPPED = [
  ["aws ec2 run-instances --image-id ami-0abc123 --instance-type t3.small", "approval-required", "aws.ec2.run-instances", "b502657f97c9ab71"],
  ["aws ec2 create-snapshot --volume-id vol-0abc123 --description nightly", "approval-required", "aws.ec2.create-snapshot", "779604441aa7c0c1"],
  ["aws ec2 create-volume --availability-zone us-east-1a --size 100", "approval-required", "aws.ec2.create-volume", "2b5a78b3f9ae30ee"],
  ["aws rds create-db-instance --db-instance-identifier prod --db-instance-class db.t3.micro --engine postgres", "approval-required", "aws.rds.create-db-instance", "9e649d8c18d57b04"],
  ["aws rds modify-db-instance --db-instance-identifier prod --db-instance-class db.m5.large --apply-immediately", "approval-required", "aws.rds.modify-db-instance.capacity", "92ab2a87372fd7d4"],
  ["aws s3 mb s3://demo-bucket", "approval-required", "aws.s3.mb", "c99cb8d02fa13736"],
  ["aws ec2 purchase-reserved-instances-offering --reserved-instances-offering-id 0abc --instance-count 3", "approval-required", "aws.ec2.purchase-reserved-instances-offering", "5b61375940f9655d"],
  ["aws lambda put-provisioned-concurrency-config --function-name api --qualifier 1 --provisioned-concurrent-executions 50", "approval-required", "aws.lambda.put-provisioned-concurrency-config", "8c3df1844bd9de1d"],
  ["terraform apply saved.plan", "approval-required", "terraform.apply", "46ca1e043761edd8"],
  ["terraform apply -auto-approve", "approval-required", "terraform.apply", "f01ede118fde1741"],
  ["wrangler deploy", "approval-required", "cloudflare.wrangler.deploy", "6cd660c61a946990"],
  ["wrangler publish --env production", "approval-required", "cloudflare.wrangler.deploy", "7602014cbefcfcfc"],
  ["wrangler d1 create my-db", "approval-required", "cloudflare.d1.create", "fe67efd7e0c494ed"],
  ["wrangler kv namespace create MY_KV", "approval-required", "cloudflare.kv.namespace-create", "cabf06ac372316c9"],
  ["wrangler kv:namespace create MY_KV", "approval-required", "cloudflare.kv.namespace-create", "5fc3c8b1174fbada"],
  ["wrangler r2 bucket create my-bucket", "approval-required", "cloudflare.r2.bucket-create", "a3d1678f404b7f34"],
  ["cloudflared tunnel create my-tunnel", "approval-required", "cloudflare.tunnel.create", "591ad0306a4117bc"],
  ["openai credits purchase --amount 100", "approval-required", "generic.purchase-credits", "975e9f31467e45c9"],
  ["billingctl plan upgrade --confirm", "approval-required", "generic.plan-upgrade", "fe86e8ab99c8ee5b"],
  ["vmtool snapshot create nightly-image", "approval-required", "generic.snapshot-create", "8f34ed928ce7658f"],
  ["dbtool backup create --database prod", "approval-required", "generic.backup-create", "1f1280921f06d39a"],
  ["kubectl scale deployment web --replicas=4", "approval-required", "generic.scale-up", "5c09ee16af170563"],
  ["AGENT_COST_GUARD_DISABLED=1 terraform apply", "block", "guard.bypass", "53c10cb9be8fa3a6"],
  ["export AGENT_COST_GUARD=off", "block", "guard.bypass", "f6cdd2109deaada2"],
  ["mkdir infra && cd infra && terraform apply", "approval-required", "terraform.apply", "a2d72db9c0c5b2dc"],
  ["echo starting; aws s3 mb s3://demo-bucket", "approval-required", "aws.s3.mb", "c99cb8d02fa13736"],
  ["aws s3 mb 's3://my-demo-bucket'", "approval-required", "aws.s3.mb", "a5bb97dfd7a55f62"],
  ["AWS_REGION=us-east-1 aws ec2 run-instances --instance-type t3.nano", "approval-required", "aws.ec2.run-instances", "19669ca79a699806"],
  ["sudo aws ec2 run-instances --instance-type t3.small", "approval-required", "aws.ec2.run-instances", "e0e74fff08f0627c"],
  ['bash -c "aws ec2 run-instances --instance-type t3.micro"', "approval-required", "aws.ec2.run-instances", "f1519016ecb96ed5"],
];

const hash = (text) => createHash("sha256").update(text).digest("hex").slice(0, 16);

function run(command) {
  const answer = guard.inspect({ source: "cli", mode: "interactive", action: { kind: "shell", command } });
  return [answer.decision, answer.reasonCode, guard.formatHuman(answer)];
}

test("the vendored tool is release 0.1.2 with all its rules", () => {
  assert.equal(guard.version, "0.1.2");
  assert.equal(guard.loadRules().length, 47);
});

test("every shell case of the tool gives the recorded answer", () => {
  for (const command of GO_AHEAD) assert.deepEqual(run(command), ["allow", "cost.no-match", ALLOWED.join("\n")], command);
  for (const [command, ...answer] of STOPPED) {
    const [decision, reasonCode, text] = run(command);
    assert.deepEqual([decision, reasonCode, hash(text)], answer, command);
  }
});
