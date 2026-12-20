import { describe, expect, test } from '@jest/globals';

import { Status } from '~/components/semantics';
import {
  type AnchorNamer,
  describeAnchorBadges,
  describeAnchorState,
  describeInitiatorLinks,
  describeLastSeen,
  describeResetCause,
  findInitiatorPeer,
  formatPeerDistance,
  getAnchorSlot,
  getInitiatorEvidenceById,
  getInitiatorMacs,
  showsRangingFigures,
} from '~/features/rtls/anchor-utils';
import {
  type RtlsAnchor,
  type RtlsDevice,
  type RtlsDeviceStats,
} from '~/features/rtls/types';

const device = (extra: Partial<RtlsDevice> = {}): RtlsDevice => ({
  id: '103',
  online: true,
  role: 'anchor-responder',
  ...extra,
});

const stats = (extra: Partial<RtlsDeviceStats> = {}): RtlsDeviceStats => ({
  id: '103',
  ...extra,
});

const siteAnchors: RtlsAnchor[] = [
  { id: 'rtls::default::anchor_0', cell: 'default', index: 0, mac: 0x10 },
  {
    id: 'rtls::default::anchor_3',
    cell: 'default',
    index: 3,
    mac: 0x13,
    systemId: 103,
  },
];

const nameOf: AnchorNamer = ({ mac }) =>
  ({ 0x10: 'A0', 0x11: 'A1', 0x12: 'A2', 0x1a: 'A10' })[mac] ?? `#${mac}`;

describe('getAnchorSlot', () => {
  test('takes the slot from the configured anchor table first', () => {
    expect(getAnchorSlot(device({ name: 'RTLS anchor A5' }), siteAnchors)).toBe(
      3
    );
  });

  test("falls back to the server's anchor name", () => {
    expect(getAnchorSlot(device({ name: 'RTLS anchor A5' }), [])).toBe(5);
  });

  test('an initiator is A0, an unnamed responder unknown', () => {
    expect(getAnchorSlot(device({ role: 'anchor-initiator' }), [])).toBe(0);
    expect(getAnchorSlot(device({ name: 'RTLS anchor 103' }), [])).toBe(
      undefined
    );
  });
});

describe('the A0 distance of a responder', () => {
  const macs = getInitiatorMacs(siteAnchors);

  test('picks the row towards the initiator', () => {
    const peer = findInitiatorPeer(
      [
        { peerMac: 0x11, distanceM: 3 },
        { peerMac: 0x10, distanceM: 14.1, madM: 0.023 },
      ],
      macs
    );
    expect(formatPeerDistance(peer)).toBe('14.10 m ±2 cm');
  });

  test('uses the only row when the initiator MAC is not configured', () => {
    expect(
      formatPeerDistance(
        findInitiatorPeer([{ peerMac: 0x20, distanceM: 9.5 }], new Set())
      )
    ).toBe('9.50 m');
  });

  test('a dash without a usable row', () => {
    expect(formatPeerDistance(findInitiatorPeer(undefined, macs))).toBe('—');
    expect(
      formatPeerDistance(
        findInitiatorPeer(
          [
            { peerMac: 0x21, distanceM: 1 },
            { peerMac: 0x22, distanceM: 2 },
          ],
          macs
        )
      )
    ).toBe('—');
  });
});

describe("an anchor's links to the initiators", () => {
  test('one per peer, in slot order', () => {
    const links = describeInitiatorLinks(
      [
        { peerMac: 0x1a, distanceM: 4 },
        { peerMac: 0x12, distanceM: 3 },
        { peerMac: 0x10, distanceM: 1 },
        { distanceM: 9 },
      ],
      undefined,
      nameOf
    );
    expect(links.map(({ name }) => name)).toEqual(['A0', 'A2', 'A10']);
    expect(links.every(({ deviationM }) => deviationM === undefined)).toBe(
      true
    );
  });

  test('the range check reading sits on the link it is against', () => {
    const links = describeInitiatorLinks(
      [
        { peerMac: 0x10, distanceM: 1 },
        { peerMac: 0x11, distanceM: 2 },
      ],
      stats({ rangeDeviationM: -0.12, rangeDeviationInitiatorMac: 0x11 }),
      nameOf
    );
    expect(links.map(({ deviationM }) => deviationM)).toEqual([
      undefined,
      -0.12,
    ]);
  });

  test('none without a TWR summary', () => {
    expect(describeInitiatorLinks(undefined, stats(), nameOf)).toEqual([]);
  });
});

describe('describeAnchorState', () => {
  const chip = (
    deviceExtra: Partial<RtlsDevice>,
    statsExtra: Partial<RtlsDeviceStats> | undefined,
    busy = false
  ) => {
    const { status, text } = describeAnchorState(
      device(deviceExtra),
      statsExtra && stats(statsExtra),
      busy
    );
    return [status, text.key.replace('rtlsAnchor.state.', '')];
  };

  test('reads the power state', () => {
    expect(chip({}, { powerState: 'operating', rangingRateHz: 9 })).toEqual([
      Status.SUCCESS,
      'ranging',
    ]);
    expect(chip({}, { powerState: 'asleep' })).toEqual([Status.OFF, 'asleep']);
    expect(chip({}, { powerState: 'standby' })).toEqual([
      Status.OFF,
      'standby',
    ]);
    expect(chip({}, { powerState: 'booting' })).toEqual([
      Status.WAITING,
      'booting',
    ]);
    expect(chip({}, { powerState: 'fault' })).toEqual([Status.ERROR, 'fault']);
  });

  test('standby and asleep explain how they differ', () => {
    expect(
      describeAnchorState(device(), stats({ powerState: 'standby' })).tooltip
    ).toEqual({ key: 'rtlsAnchor.stateTooltip.standby' });
    expect(
      describeAnchorState(device(), stats({ powerState: 'asleep' })).tooltip
    ).toEqual({ key: 'rtlsAnchor.stateTooltip.asleep' });
  });

  test('an operating anchor that does not range says so', () => {
    expect(chip({}, { powerState: 'operating', uwbStatus: 3 })).toEqual([
      Status.WARNING,
      'notRanging',
    ]);
    expect(chip({}, { powerState: 'operating', rangingRateHz: 0 })).toEqual([
      Status.WARNING,
      'notRanging',
    ]);
  });

  test('a lost anchor is offline, or off when it was powering down', () => {
    expect(chip({ online: false }, { powerState: 'operating' })).toEqual([
      Status.ERROR,
      'offline',
    ]);
    expect(chip({ online: false }, { powerState: 'off' })).toEqual([
      Status.OFF,
      'off',
    ]);
    expect(chip({}, { powerState: 'operating', stale: true })).toEqual([
      Status.WARNING,
      'noTelemetry',
    ]);
  });

  test('a sleep/wake in flight overrides the reboot gap', () => {
    expect(chip({ online: false }, undefined, true)).toEqual([
      Status.WAITING,
      'switching',
    ]);
  });

  test('older firmware without a power state falls back to the latch', () => {
    expect(chip({ sleeping: true }, {})).toEqual([Status.OFF, 'asleep']);
    expect(chip({}, undefined)).toEqual([Status.SUCCESS, 'online']);
  });

  test('ranging figures only while the anchor ranges or may range', () => {
    expect(
      showsRangingFigures(device(), stats({ powerState: 'operating' }))
    ).toBe(true);
    expect(showsRangingFigures(device(), stats({ powerState: 'asleep' }))).toBe(
      false
    );
    expect(showsRangingFigures(device({ online: false }), undefined)).toBe(
      false
    );
  });
});

describe('describeAnchorBadges', () => {
  test('none for a clean anchor', () => {
    expect(
      describeAnchorBadges(
        stats({ powerState: 'operating', uwbStatus: 1 }),
        nameOf
      )
    ).toEqual([]);
  });

  test('most severe first', () => {
    const badges = describeAnchorBadges(
      stats({
        rangeDeviationM: 0.1,
        lowBattery: true,
        uwbStatus: 3,
        radioRestarts: 2,
        ethernetDrops: 1,
      }),
      nameOf
    );
    expect(badges.map(({ id, status }) => [id, status])).toEqual([
      ['lowBattery', Status.ERROR],
      ['uwb', Status.ERROR],
      ['rangeDeviation', Status.WARNING],
      ['radioRestarts', Status.WARNING],
      ['ethernetDrops', Status.WARNING],
    ]);
    expect(badges[3].text.values).toEqual({ count: 2 });
  });

  test('radio restarts say what they count', () => {
    expect(
      describeAnchorBadges(stats({ radioRestarts: 1 }), nameOf)[0].tooltip?.key
    ).toBe('rtlsAnchor.badgeTooltip.radioRestarts');
  });

  test('names a UWB hardware failure apart from a refused configuration', () => {
    expect(
      describeAnchorBadges(stats({ uwbStatus: 4 }), nameOf)[0].text.key
    ).toBe('rtlsAnchor.badge.uwbHardware');
  });
});

describe('detail formatting', () => {
  test('names the reset-cause bits', () => {
    expect(describeResetCause(0x12)).toBe('software, watchdog');
    expect(describeResetCause(0)).toBe('—');
    expect(describeResetCause(0x10000)).toBe('0x10000');
  });

  test('coarsens the last-seen age', () => {
    expect(describeLastSeen(12.4)).toEqual({
      key: 'rtlsAnchor.lastSeen.seconds',
      values: { count: 12 },
    });
    expect(describeLastSeen(150).values).toEqual({ count: 3 });
    expect(describeLastSeen(7300).key).toBe('rtlsAnchor.lastSeen.hours');
    expect(describeLastSeen(undefined).key).toBe('rtlsAnchor.lastSeen.unknown');
  });
});

describe('initiator ranging evidence', () => {
  const a0 = device({ id: '101', role: 'anchor-initiator' });
  const responder = (id: string, extra: Partial<RtlsDevice> = {}) =>
    device({ id, ...extra });
  const operating = stats({ powerState: 'operating', rangingRateHz: 50 });
  const evidenceOf = (
    anchors: RtlsDevice[],
    statsById: Record<string, RtlsDeviceStats>,
    site: RtlsAnchor[] = []
  ) => getInitiatorEvidenceById(anchors, statsById, site)['101'];

  test('A0 ranges when an online responder hears it', () => {
    const evidence = evidenceOf([a0, responder('102'), responder('103')], {
      '102': stats({ powerState: 'asleep', rangingRateHz: 0 }),
      '103': stats({ powerState: 'operating', rangingRateHz: 9.8 }),
    });
    expect(evidence).toBe('hearing');
    expect(describeAnchorState(a0, operating, false, evidence)).toEqual({
      status: Status.SUCCESS,
      text: { key: 'rtlsAnchor.state.ranging' },
    });
  });

  test('every responder asleep: A0 is not heard, whatever its own rate', () => {
    const evidence = evidenceOf([a0, responder('102'), responder('103')], {
      '102': stats({ powerState: 'asleep' }),
      '103': stats({ powerState: 'asleep', rangingRateHz: 0 }),
    });
    expect(evidence).toBe('unheard');
    expect(describeAnchorState(a0, operating, false, evidence)).toEqual({
      status: Status.WARNING,
      text: { key: 'rtlsAnchor.state.unheard' },
    });
  });

  test('A0 alone (responders lost or absent) is not ranging', () => {
    const evidence = evidenceOf([a0, responder('102', { online: false })], {
      '102': stats({ powerState: 'operating', rangingRateHz: 9 }),
    });
    expect(evidence).toBe('alone');
    expect(evidenceOf([a0], {})).toBe('alone');
    expect(describeAnchorState(a0, operating, false, evidence).text.key).toBe(
      'rtlsAnchor.state.notRanging'
    );
  });

  test('a stale responder snapshot is no evidence', () => {
    expect(
      evidenceOf([a0, responder('102')], {
        '102': stats({ rangingRateHz: 9, stale: true }),
      })
    ).toBe('unheard');
  });

  test("only responders of A0's own cell count", () => {
    const otherA0 = device({ id: '201', role: 'anchor-initiator' });
    const site: RtlsAnchor[] = [
      { id: 'rtls::north::anchor_0', cell: 'north', index: 0, systemId: 101 },
      { id: 'rtls::north::anchor_1', cell: 'north', index: 1, systemId: 102 },
      { id: 'rtls::south::anchor_0', cell: 'south', index: 0, systemId: 201 },
      { id: 'rtls::south::anchor_1', cell: 'south', index: 1, systemId: 202 },
    ];
    const verdicts = getInitiatorEvidenceById(
      [a0, responder('102'), otherA0, responder('202')],
      {
        '102': stats({ rangingRateHz: 0 }),
        '202': stats({ rangingRateHz: 9 }),
      },
      site
    );
    expect(verdicts).toEqual({ '101': 'unheard', '201': 'hearing' });
  });

  test('"Ranging" needs a positive measured rate', () => {
    expect(
      describeAnchorState(
        a0,
        stats({ powerState: 'operating', uwbStatus: 1 }),
        false,
        'hearing'
      ).text.key
    ).toBe('rtlsAnchor.state.notRanging');
  });
});

describe('stale telemetry', () => {
  test('an online anchor whose stats stopped reads "Telemetry unavailable", not "Offline"', () => {
    expect(
      describeAnchorState(
        device(),
        stats({ powerState: 'operating', rangingRateHz: 9, stale: true })
      )
    ).toEqual({
      status: Status.WARNING,
      text: { key: 'rtlsAnchor.state.noTelemetry' },
    });
    expect(
      showsRangingFigures(
        device(),
        stats({ powerState: 'operating', stale: true })
      )
    ).toBe(false);
  });
});

describe('battery warning', () => {
  test('a pack below its warning level is a warning badge', () => {
    expect(
      describeAnchorBadges(stats({ batteryWarning: true }), nameOf).map(
        ({ id, status }) => [id, status]
      )
    ).toEqual([['batteryWarning', Status.WARNING]]);
  });

  test('the low-battery latch stays the one error badge', () => {
    expect(
      describeAnchorBadges(
        stats({ batteryWarning: true, lowBattery: true }),
        nameOf
      ).map(({ id }) => id)
    ).toEqual(['lowBattery']);
  });
});
