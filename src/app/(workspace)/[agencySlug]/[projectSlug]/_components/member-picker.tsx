"use client";

import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useProject, type ProjectPerson } from "./project-provider";

/** Picks a person from the project, grouped by which side they are on; `null` is "Unassigned". */
export function MemberPicker({
  id,
  value,
  onChange,
  disabled,
  placeholder = "Unassigned",
}: {
  id?: string;
  value: string | null;
  onChange: (userId: string | null) => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  const { people, peopleById } = useProject();
  const label = (userId: string | null) => (userId ? (peopleById.get(userId)?.name ?? "Unknown person") : placeholder);

  return (
    <Select value={value} onValueChange={(next) => onChange((next as string | null) ?? null)} disabled={disabled}>
      <SelectTrigger id={id} size="sm" className="max-w-48">
        <SelectValue>{(current: string | null) => <span className="truncate">{label(current)}</span>}</SelectValue>
      </SelectTrigger>
      <SelectContent align="start">
        <SelectItem value={null}>{placeholder}</SelectItem>
        <PeopleGroup title="Agency team" people={people.agencyTeam} />
        <PeopleGroup title="Client team" people={people.clients} />
      </SelectContent>
    </Select>
  );
}

function PeopleGroup({ title, people }: { title: string; people: ProjectPerson[] }) {
  if (people.length === 0) return null;
  return (
    <SelectGroup>
      <SelectLabel>{title}</SelectLabel>
      {people.map((person) => (
        <SelectItem key={person.id} value={person.id}>
          {person.name}
        </SelectItem>
      ))}
    </SelectGroup>
  );
}
