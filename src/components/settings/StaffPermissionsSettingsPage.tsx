import React from 'react';
import { getStrings } from '../../lib/i18n';
import { SettingsSubHeader } from './SettingsPrimitives';
import {
  StaffPermissionsRedesigned,
  type StaffPermissionsRedesignedProps,
} from './StaffPermissionsRedesigned';

export const StaffPermissionsSettingsPage: React.FC<StaffPermissionsRedesignedProps> = ({
  accessSchedule,
  serverNowMs,
  ...baseProps
}) => {
  const { lang, onBack } = baseProps;
  const t = getStrings(lang);

  return (
    <div className="space-y-4 pb-8">
      <SettingsSubHeader
        title={t.settingsHub.categories.staff.title}
        subtitle={
          lang === 'hi'
            ? 'आसान व साफ़ अधिकार नियंत्रण'
            : 'Simple team & financial privacy controls'
        }
        backLabel={t.settingsHub.backToSettings}
        onBack={onBack}
        hideBackOnDesktop
      />

      <StaffPermissionsRedesigned
        {...baseProps}
        accessSchedule={accessSchedule}
        serverNowMs={serverNowMs}
      />
    </div>
  );
};
