/**
 * Query parameter that points an E2E build at a server port at load time.
 *
 * A prebuilt E2E bundle is reused across harness runs, each with its own
 * server port, so the port cannot only be a build-time constant.
 */
export const E2E_SERVER_PORT_PARAM = 'e2eServerPort';

const parsePort = (raw: string | null | undefined): number | undefined => {
  if (raw === null || raw === undefined || raw.trim() === '') {
    return undefined;
  }

  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 && parsed < 65_536
    ? parsed
    : undefined;
};

/**
 * Port the E2E harness told this build to connect to, or `undefined` when it
 * gave no usable value.
 *
 * The page URL wins over the value baked in at build time. Validated rather
 * than coerced: `Number('abc')` is `NaN`, which the onboarding saga would
 * silently resolve to the standard port.
 */
export const resolveE2EServerPort = ({
  href,
  baked,
}: {
  href: string | undefined;
  baked: string | undefined;
}): number | undefined => {
  const fromUrl =
    href === undefined
      ? undefined
      : parsePort(new URL(href).searchParams.get(E2E_SERVER_PORT_PARAM));
  return fromUrl ?? parsePort(baked);
};
