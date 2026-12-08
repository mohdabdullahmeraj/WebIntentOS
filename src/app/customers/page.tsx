"use client";

import { Badge, Card, PageTitle, Row, Td, Th, useData } from "@/components/ui";
import { inr } from "@/lib/store";

export default function Customers() {
  const { data } = useData("r=customers");
  return (
    <div>
      <PageTitle title="Customers" sub={data ? `${data.total} customers` : "Loading…"} />
      <Card>
        <table className="w-full">
          <thead><tr><Th>ID</Th><Th>Name</Th><Th>City</Th><Th>Tier</Th><Th>Orders</Th><Th>Failed</Th><Th>Spent</Th><Th>Risk</Th><Th /></tr></thead>
          <tbody>
            {data?.rows.map((c: any) => (
              <Row key={c.id} id={c.id} href={`/customers/${c.id}`}>
                <Td className="font-mono">{c.id}</Td>
                <Td>{c.name}</Td>
                <Td>{c.city}</Td>
                <Td>{c.tier}</Td>
                <Td>{c.orders}</Td>
                <Td>{c.failed}</Td>
                <Td className="tabular-nums">{inr(c.spent)}</Td>
                <Td>{c.flagged ? <Badge tone="failed">flagged</Badge> : ""}</Td>
              </Row>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
