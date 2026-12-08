// Project page: Context Radar + Leave planner + settings.
import React, { useEffect, useState, useCallback } from 'react';
import ForgeReconciler, {
  Box, Stack, Inline, Heading, Text, Lozenge, Button, LoadingButton, SectionMessage, Spinner,
  Tabs, TabList, Tab, TabPanel, User, UserPicker, Toggle, Label, Link, DynamicTable, DonutChart,
  HorizontalBarChart, Tag, xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { HealthLozenge, Stat, RISK_LABEL, ago } from './shared';

const section = xcss({ padding: 'space.200', borderRadius: 'border.radius.200', borderColor: 'color.border', borderWidth: 'border.width', borderStyle: 'solid' });
const impactAppearance = { Severe: 'removed', Moderate: 'moved', Low: 'success' };

const IssueLink = ({ issue }) => (issue.url ? <Link href={issue.url} openNewTab>{issue.key}</Link> : <Text>{issue.key}</Text>);

const LeavePlanner = ({ people, onDone }) => {
  const [who, setWho] = useState(null);
  const [plan, setPlan] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState({});
  const [done, setDone] = useState({});
  const [error, setError] = useState(null);

  const run = async (accountId) => {
    setWho(accountId);
    setPlan(null);
    setDone({});
    setError(null);
    if (!accountId) return;
    setLoading(true);
    try {
      setPlan(await invoke('getLeavePlan', { accountId }));
    } catch (e) {
      setError(e.message || String(e));
    }
    setLoading(false);
  };

  const handOff = async (item) => {
    setBusy((b) => ({ ...b, [item.key]: true }));
    try {
      await invoke('handOff', { issueKey: item.key, accountId: item.cover.accountId });
      setDone((d) => ({ ...d, [item.key]: true }));
      onDone && onDone();
    } catch (e) {
      setError(e.message || String(e));
    }
    setBusy((b) => ({ ...b, [item.key]: false }));
  };

  const handOffAll = async () => {
    for (const item of plan.issues.filter((i) => i.cover && !done[i.key])) {
      // sequential on purpose: each reassignment fires its own brief
      // eslint-disable-next-line no-await-in-loop
      await handOff(item);
    }
  };

  return (
    <Stack space="space.200">
      <Text>Someone going on leave, switching teams or leaving the company? Pick them and Relay plans who should cover each of their issues — chosen by who already has context — then hands each one off with a brief.</Text>
      <Inline space="space.200" alignBlock="end" shouldWrap>
        <Box xcss={xcss({ width: '320px' })}>
          <UserPicker label="Who is going away?" name="leaver" placeholder="Choose a person" onChange={(u) => run(u?.id || null)} />
        </Box>
        {people.slice(0, 4).map((p) => (
          <Button key={p.accountId} appearance="subtle" onClick={() => run(p.accountId)}>{p.displayName}</Button>
        ))}
      </Inline>
      {loading && <Inline space="space.100"><Spinner size="small" /><Text>Working out coverage…</Text></Inline>}
      {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
      {plan && (
        <Stack space="space.150">
          <SectionMessage appearance={plan.uncoveredWithContext ? 'warning' : 'success'} title="Coverage plan">
            <Text>{plan.summary}</Text>
          </SectionMessage>
          {plan.issues.length > 0 && (
            <DynamicTable
              head={{ cells: [
                { key: 'k', content: 'Issue' }, { key: 's', content: 'Summary' }, { key: 'h', content: 'Health' },
                { key: 'c', content: 'Suggested cover' }, { key: 'w', content: 'Why' }, { key: 'a', content: '' },
              ] }}
              rows={plan.issues.map((i) => ({
                key: i.key,
                cells: [
                  { key: 'k', content: <IssueLink issue={i} /> },
                  { key: 's', content: i.summary },
                  { key: 'h', content: <HealthLozenge health={i.health} label={i.healthLabel} /> },
                  { key: 'c', content: i.cover ? <User accountId={i.cover.accountId} /> : <Text>Nobody</Text> },
                  { key: 'w', content: i.coverHasContext ? i.cover.why : <Lozenge appearance="moved">cold start</Lozenge> },
                  { key: 'a', content: done[i.key] ? <Lozenge appearance="success">handed off</Lozenge> : i.cover ? <LoadingButton isLoading={!!busy[i.key]} onClick={() => handOff(i)}>Hand off</LoadingButton> : '' },
                ],
              }))}
            />
          )}
          {plan.issues.some((i) => i.cover && !done[i.key]) && (
            <Inline><Button appearance="primary" onClick={handOffAll}>Hand off all with briefs</Button></Inline>
          )}
        </Stack>
      )}
      {!who && <Text color="color.text.subtle">Nothing changes until you press “Hand off”: it reassigns the issue and Relay comments a brief for the new owner.</Text>}
    </Stack>
  );
};

const Radar = () => {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    setError(null);
    invoke('getRadar').then(setData).catch((e) => setError(e.message || String(e)));
  }, []);
  useEffect(load, [load]);

  const toggleAuto = async () => {
    setSaving(true);
    const settings = await invoke('saveSettings', { autoBrief: !data.settings.autoBrief });
    setData((d) => ({ ...d, settings }));
    setSaving(false);
  };

  if (error) return <SectionMessage appearance="error" title="Relay couldn't scan this project"><Text>{error}</Text></SectionMessage>;
  if (!data) return <Inline space="space.100" alignBlock="center"><Spinner /><Text>Scanning open issues, comments and history…</Text></Inline>;

  const { radar, settings, log } = data;
  const t = radar.totals;
  const riskData = Object.entries(radar.riskCounts).map(([code, n]) => ({ label: RISK_LABEL[code] || code, value: n, type: RISK_LABEL[code] || code }));
  const healthBands = [
    { band: 'Healthy (80+)', issues: t.open - t.atRisk - t.needsAttention },
    { band: 'Needs attention', issues: t.needsAttention },
    { band: 'At risk (<55)', issues: t.atRisk },
  ];

  return (
    <Stack space="space.300">
      <Inline spread="space-between" alignBlock="center">
        <Stack space="space.050">
          <Heading size="large">Relay · Context Radar</Heading>
          <Text color="color.text.subtle">{`Where context is thin, stuck or concentrated in one person across ${t.open} open issues in ${radar.projectKey}.`}</Text>
        </Stack>
        <Button onClick={load}>Rescan</Button>
      </Inline>

      <Inline space="space.150" shouldWrap>
        <Stat label="Average context health" value={t.avgHealth} appearance={t.avgHealth >= 80 ? 'added' : t.avgHealth >= 55 ? 'default' : 'removed'} />
        <Stat label="Issues at risk" value={t.atRisk} appearance={t.atRisk ? 'removed' : 'added'} />
        <Stat label="Unanswered questions" value={t.openQuestions} appearance={t.openQuestions ? 'important' : 'added'} />
        <Stat label="Blocked" value={t.blocked} appearance={t.blocked ? 'important' : 'added'} />
        <Stat label="Solo-context issues" value={t.soloContext} appearance={t.soloContext ? 'important' : 'added'} />
      </Inline>

      <Tabs id="radar-tabs">
        <TabList>
          <Tab>Issues at risk</Tab>
          <Tab>People & leave impact</Tab>
          <Tab>Leave planner</Tab>
          <Tab>Activity & settings</Tab>
        </TabList>

        <TabPanel>
          <Box paddingBlock="space.200">
            <Stack space="space.200">
              {t.open > 0 && (
                <Inline space="space.200" shouldWrap>
                  <Box xcss={section}>
                    <HorizontalBarChart title="Context health" data={healthBands} xAccessor="issues" yAccessor="band" width={420} height={200} />
                  </Box>
                  {riskData.length > 0 && (
                    <Box xcss={section}>
                      <DonutChart title="Why context is at risk" data={riskData} valueAccessor="value" labelAccessor="label" colorAccessor="type" width={380} height={220} />
                    </Box>
                  )}
                </Inline>
              )}
              <DynamicTable
                emptyView="No open issues in this project."
                rowsPerPage={15}
                head={{ cells: [
                  { key: 'k', content: 'Issue' }, { key: 's', content: 'Summary' }, { key: 'o', content: 'Owner' },
                  { key: 'h', content: 'Health' }, { key: 'r', content: 'Risks' }, { key: 't', content: 'Top concern' },
                ] }}
                rows={radar.issues.map((i) => ({
                  key: i.key,
                  cells: [
                    { key: 'k', content: <IssueLink issue={i} /> },
                    { key: 's', content: i.summary },
                    { key: 'o', content: i.assignee ? <User accountId={i.assignee.accountId} /> : <Lozenge appearance="removed">unassigned</Lozenge> },
                    { key: 'h', content: <HealthLozenge health={i.health} label={i.healthLabel} /> },
                    { key: 'r', content: <Inline space="space.050" shouldWrap>{i.riskCodes.slice(0, 3).map((c) => <Tag key={c} text={RISK_LABEL[c] || c} />)}</Inline> },
                    { key: 't', content: i.topRisk },
                  ],
                }))}
              />
            </Stack>
          </Box>
        </TabPanel>

        <TabPanel>
          <Box paddingBlock="space.200">
            <Stack space="space.150">
              <Text>If this person were away tomorrow, how much context would go with them? “Solo context” means nobody but the owner has ever touched the issue.</Text>
              <DynamicTable
                emptyView="No assigned open issues."
                head={{ cells: [
                  { key: 'p', content: 'Person' }, { key: 'o', content: 'Owns' }, { key: 'r', content: 'At risk' },
                  { key: 's', content: 'Solo context' }, { key: 'c', content: 'Helps on others' }, { key: 'i', content: 'Leave impact' },
                ] }}
                rows={radar.people.map((p) => ({
                  key: p.accountId,
                  cells: [
                    { key: 'p', content: <User accountId={p.accountId} /> },
                    { key: 'o', content: String(p.owned) },
                    { key: 'r', content: String(p.atRisk) },
                    { key: 's', content: String(p.soloContext) },
                    { key: 'c', content: String(p.contextOn) },
                    { key: 'i', content: <Lozenge appearance={impactAppearance[p.leaveImpact]} isBold>{p.leaveImpact}</Lozenge> },
                  ],
                }))}
              />
            </Stack>
          </Box>
        </TabPanel>

        <TabPanel>
          <Box paddingBlock="space.200">
            <LeavePlanner people={radar.people} onDone={() => setTimeout(load, 4000)} />
          </Box>
        </TabPanel>

        <TabPanel>
          <Box paddingBlock="space.200">
            <Stack space="space.200">
              <Box xcss={section}>
                <Inline space="space.150" alignBlock="center">
                  <Toggle id="autobrief" isChecked={settings.autoBrief} isDisabled={saving} onChange={toggleAuto} />
                  <Label labelFor="autobrief">Post a handoff brief automatically whenever an issue in this project is reassigned</Label>
                </Inline>
              </Box>
              <Heading size="small">Recent handoffs</Heading>
              {log.length === 0 ? (
                <Text color="color.text.subtle">No handoffs yet. Reassign an issue, or use the Leave planner.</Text>
              ) : (
                <DynamicTable
                  head={{ cells: [{ key: 'w', content: 'When' }, { key: 'i', content: 'Issue' }, { key: 't', content: 'Briefed' }, { key: 'h', content: 'Health then' }, { key: 'x', content: 'Carried over' }, { key: 'r', content: 'Trigger' }] }}
                  rows={log.map((l, n) => ({
                    key: `${l.issueKey}-${n}`,
                    cells: [
                      { key: 'w', content: ago(l.at) },
                      { key: 'i', content: l.issueKey },
                      { key: 't', content: l.to || 'team' },
                      { key: 'h', content: String(l.health) },
                      { key: 'x', content: `${l.decisions} decisions, ${l.openQuestions} open Qs` },
                      { key: 'r', content: l.trigger },
                    ],
                  }))}
                />
              )}
            </Stack>
          </Box>
        </TabPanel>
      </Tabs>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <Radar />
  </React.StrictMode>,
);
