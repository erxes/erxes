import { Label, Switch } from 'erxes-ui';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { MemberRecordPlace, useMemberRecords } from './useMemberRecords';

const PlaceSwitch = ({
  place,
  onChange,
}: {
  place: MemberRecordPlace;
  onChange: (on: boolean) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'team-member' });
  const id = useId();

  return (
    <div className="flex items-center justify-between gap-3">
      <Label htmlFor={id}>
        {t('also-add-to', 'Also add to {{label}}', { label: place.label })}
      </Label>
      <Switch id={id} checked={place.on} onCheckedChange={onChange} />
    </div>
  );
};

/** "Also add to People" for each installed plugin that keeps members; nothing without one. */
export const MemberRecordSwitches = ({
  places,
  set,
}: Pick<ReturnType<typeof useMemberRecords>, 'places' | 'set'>) =>
  places.map((place) => (
    <PlaceSwitch key={place.plugin} place={place} onChange={(on) => set(place.plugin, on)} />
  ));
