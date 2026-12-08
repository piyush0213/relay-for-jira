// Issue panel: the live context brief for the issue being viewed.
import React, { useEffect, useState, useCallback } from 'react';
import ForgeReconciler, {
  Box, Stack, Inline, Heading, Text, Strong, Em, Lozenge, Badge, Button, LoadingButton,
  SectionMessage, Spinner, Tabs, TabList, Tab, TabPanel, User, UserPicker, ProgressBar, xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { HealthLozenge, sevAppearance, ago } from './shared';

const card = xcss({ padding: 'space.150', borderRadius: 'border.radius.200', borderColor: 'color.border', borderWidth: 'border.width', borderStyle: 'solid' });

const Brief = () => {
  const [brief, setBrief] = useState(null);
  const [error, setError] = useState(null);
  const [recipient, setRecipient] = useState(null);
  const [posting, setPosting] = useState(false);
  const [posted, setPosted] = useState(null);

  const load = useCallback(() => {
    setError(null);
    invoke('getBrief').then(setBrief).catch((e) => setError(e.message || String(e)));
  }, []);
  useEffect(load, [load]);

  const post = async () => {
    setPosting(true);
    try {
      const r = await invoke('postHandoff', { recipientId: recipient });
      setPosted(r.to ? `Handoff brief posted for ${r.to}.` : 'Handoff brief posted as a comment.');
      load();
    } catch (e) {
      setError(e.message || String(e));
    }
    setPosting(false);
  };

  if (error) return <SectionMessage appearance="error" title="Relay couldn't read this issue"><Text>{error}</Text></SectionMessage>;
  if (!brief) return <Inline space="space.100" alignBlock="center"><Spinner size="small" /><Text>Reading comments, history and links…</Text></Inline>;

  const openBlockers = brief.blockers.filter((b) => !b.done);

  return (
    <Stack space="space.200">
      <Inline spread="space-between" alignBlock="center" shouldWrap>
        <Inline space="space.100" alignBlock="center">
          <Text weight="bold">Context health</Text>
          <HealthLozenge health={brief.health} label={brief.healthLabel} />
        </Inline>
        <Text size="small" color="color.text.subtle">
          {`${brief.ageDays}d old · ${brief.daysInStatus}d in ${brief.status} · idle ${brief.idleDays}d`}
        </Text>
      </Inline>
      <ProgressBar value={brief.health / 100} appearance={brief.health >= 80 ? 'success' : 'default'} ariaLabel="Context health" />

      {brief.risks.length > 0 && (
        <SectionMessage appearance={brief.health < 55 ? 'warning' : 'information'} title={`${brief.risks.length} context risk${brief.risks.length > 1 ? 's' : ''}`}>
          <Stack space="space.050">
            {brief.risks.map((r) => (
              <Inline key={r.code} space="space.100" alignBlock="center">
                <Lozenge appearance={sevAppearance(r.severity)}>{r.severity}</Lozenge>
                <Text>{r.message}</Text>
              </Inline>
            ))}
          </Stack>
        </SectionMessage>
      )}

      <Tabs id="relay-tabs">
        <TabList>
          <Tab>Next steps</Tab>
          <Tab>{`Decisions (${brief.decisions.length})`}</Tab>
          <Tab>{`Open Qs (${brief.openQuestions.length})`}</Tab>
          <Tab>{`People (${brief.contextHolders.length})`}</Tab>
          <Tab>Timeline</Tab>
        </TabList>

        <TabPanel>
          <Box paddingBlock="space.150">
            <Stack space="space.100">
              {brief.nextSteps.map((s, i) => (
                <Inline key={i} space="space.100" alignBlock="start">
                  <Badge appearance="primary">{i + 1}</Badge>
                  <Text>{s}</Text>
                </Inline>
              ))}
              {openBlockers.length > 0 && (
                <Box xcss={card}>
                  <Stack space="space.050">
                    <Text weight="bold">Blocked by</Text>
                    {openBlockers.map((b) => (
                      <Text key={b.key}>{`${b.key} — ${b.summary} (${b.status})`}</Text>
                    ))}
                  </Stack>
                </Box>
              )}
            </Stack>
          </Box>
        </TabPanel>

        <TabPanel>
          <Box paddingBlock="space.150">
            {brief.decisions.length === 0 ? (
              <Text color="color.text.subtle">No decisions recorded in comments yet. Relay looks for phrases like “we decided”, “agreed”, “going with”.</Text>
            ) : (
              <Stack space="space.100">
                {brief.decisions.slice().reverse().map((d, i) => (
                  <Box key={i} xcss={card}>
                    <Stack space="space.050">
                      <Text>{d.text}</Text>
                      <Text size="small" color="color.text.subtle">{`${d.author} · ${ago(d.at)}`}</Text>
                    </Stack>
                  </Box>
                ))}
              </Stack>
            )}
          </Box>
        </TabPanel>

        <TabPanel>
          <Box paddingBlock="space.150">
            {brief.openQuestions.length === 0 ? (
              <Text color="color.text.subtle">{`No unanswered questions. ${brief.answeredQuestions} question(s) in the thread already have replies.`}</Text>
            ) : (
              <Stack space="space.100">
                {brief.openQuestions.map((q, i) => (
                  <Box key={i} xcss={card}>
                    <Stack space="space.050">
                      <Text>{`“${q.text}”`}</Text>
                      <Inline space="space.100" alignBlock="center" shouldWrap>
                        <Text size="small" color="color.text.subtle">{`${q.author} · ${ago(q.at)}`}</Text>
                        {q.askedTo.length > 0 && <Lozenge appearance="new">{`waiting on ${q.askedTo.join(', ')}`}</Lozenge>}
                        {q.ageDays >= 2 && <Lozenge appearance="removed">{`${q.ageDays}d unanswered`}</Lozenge>}
                      </Inline>
                    </Stack>
                  </Box>
                ))}
              </Stack>
            )}
          </Box>
        </TabPanel>

        <TabPanel>
          <Box paddingBlock="space.150">
            <Stack space="space.100">
              {brief.contextHolders.map((h) => (
                <Inline key={h.accountId} spread="space-between" alignBlock="center">
                  <Inline space="space.100" alignBlock="center">
                    <User accountId={h.accountId} />
                    {h.isAssignee && <Lozenge appearance="inprogress">owner</Lozenge>}
                  </Inline>
                  <Text size="small" color="color.text.subtle">{h.why}</Text>
                </Inline>
              ))}
              {brief.contextHolders.length === 0 && <Text color="color.text.subtle">Nobody has worked on this issue yet.</Text>}
            </Stack>
          </Box>
        </TabPanel>

        <TabPanel>
          <Box paddingBlock="space.150">
            <Stack space="space.075">
              {brief.timeline.map((t, i) => (
                <Text key={i}>
                  <Strong>{ago(t.at)}</Strong>
                  {` · ${t.text}`}
                  {t.by ? <Em>{` (${t.by})`}</Em> : ''}
                </Text>
              ))}
              {brief.timeline.length === 0 && <Text color="color.text.subtle">No changes recorded yet.</Text>}
            </Stack>
          </Box>
        </TabPanel>
      </Tabs>

      <Box xcss={card}>
        <Stack space="space.100">
          <Heading size="small">Hand this issue off</Heading>
          <Text size="small" color="color.text.subtle">Relay posts this brief as a comment and @mentions the person picking it up. Reassigning the issue does this automatically.</Text>
          <UserPicker label="Brief for (optional)" name="recipient" placeholder="Choose a teammate" onChange={(u) => setRecipient(u?.id || null)} />
          <Inline space="space.100" alignBlock="center">
            <LoadingButton appearance="primary" isLoading={posting} onClick={post}>Post handoff brief</LoadingButton>
            <Button appearance="subtle" onClick={load}>Refresh</Button>
          </Inline>
          {posted && <SectionMessage appearance="success"><Text>{posted}</Text></SectionMessage>}
        </Stack>
      </Box>
      <Text size="small" color="color.text.subtlest">{`Built from ${brief.stats.comments} comments, ${brief.stats.historyEntries} history entries and ${brief.blockers.length + brief.dependents.length} links.`}</Text>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <Brief />
  </React.StrictMode>,
);
