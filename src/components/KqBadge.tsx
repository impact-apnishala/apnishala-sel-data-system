type Kq = {
  id: string;
  question: string;
  action: string;
};

export const keyQuestions: Record<string, Kq> = {
  "01": { id: "KQ 01", question: "How many Schools/Partners, Groups and students are we working with?", action: "Use this to understand programme reach and plan staffing and support." },
  "02": { id: "KQ 02", question: "What proportion of planned SEL sessions has each School/Partner completed this month or quarter?", action: "Follow up with Schools/Partners or Groups that need session recovery support." },
  "03": { id: "KQ 03", question: "What is our average session attendance by School/Partner?", action: "Identify Groups with low attendance and plan a follow-up with the School/Partner." },
  "04": { id: "KQ 04", question: "What proportion of planned 1:1 and classroom conversations have we completed?", action: "Identify Groups that need classroom or 1:1 conversation follow-up." },
  "05": { id: "KQ 05", question: "How many educator engagements have we recorded by School/Partner?", action: "Identify Schools/Partners needing educator engagement follow-up." },
  "06": { id: "KQ 06", question: "What proportion of educators are participating in our engagements by School/Partner?", action: "Target Schools/Partners where engagement reaches too few educators." },
  "07": { id: "KQ 07", question: "How many caregiver engagements have we recorded by School/Partner?", action: "Flag Schools/Partners where caregiver engagement has not occurred." },
  "08": { id: "KQ 08", question: "What proportion of caregivers are participating in our engagements by School/Partner?", action: "Plan targeted outreach where caregiver participation is low." },
  "09": { id: "KQ 09", question: "How many sessions have we co-facilitated by School/Partner and month?", action: "Plan co-facilitation support where it is most needed." },
  "10": { id: "KQ 10", question: "What proportion of students has completed their Observation, SJT and SR assessments by term?", action: "Prioritise assessment completion for eligible students and Groups." },
  "11": { id: "KQ 11", question: "Which SEL competency reflects the greatest need for support in each Group?", action: "Use the pattern to prioritise SEL support and facilitator planning." },
  "12": { id: "KQ 12", question: "What proportion of students has improved, stayed consistent or regressed from pre to post assessment?", action: "Investigate Groups with regression and identify approaches linked to improvement." }
};

export function KqBadge({ ids }: { ids: string | string[] }) {
  const items = (Array.isArray(ids) ? ids : [ids]).map((id) => keyQuestions[id]).filter(Boolean);
  return <span className="kq-badges">{items.map((item) => <span className="kq-badge" tabIndex={0} key={item.id}>{item.id}<span className="kq-tooltip" role="tooltip"><strong>{item.question}</strong><span><b>Action:</b> {item.action}</span></span></span>)}</span>;
}
