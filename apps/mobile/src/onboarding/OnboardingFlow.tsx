import { Platform } from "react-native";
import { useBack } from "../navigation/use-back";
import { Welcome } from "./Welcome";
import { useReducer, useState, type ReactNode } from "react";

import { RestoreFlow } from "../backup/RestoreFlow";
import { createCycleSettingsRepository } from "../data/cycle-settings";
import type { Profile } from "../data/profile";
import { createProfileRepository } from "../data/profile-repository";
import { t, type TranslationKey } from "../i18n";
import { usePlatform } from "../platform/context";
import { StepFrame } from "./controls";
import {
  buildResult,
  canContinue,
  initialDraft,
  initialOnboardingState,
  isLastStep,
  onboardingReducer,
  stepsFor,
  type Draft,
  type OnboardingAction,
  type OnboardingState,
  type Step,
} from "./onboarding-state";
import { PinSetup } from "./PinSetup";
import { RestoreEntry } from "./RestoreEntry";
import {
  AdultStep,
  ChildrenStep,
  CycleSetupStep,
  CycleStep,
  DeviceStep,
  DisclaimerStep,
  FormStep,
  GoalsStep,
  NameStep,
  PinStep,
  TenureStep,
  type StepProps,
} from "./steps";

const TITLES: Record<Step, TranslationKey> = {
  name: "onboarding.name.title",
  form: "onboarding.form.title",
  adult: "onboarding.adult.title",
  tenure: "onboarding.tenure.title",
  children: "onboarding.children.title",
  goals: "onboarding.goals.title",
  cycle: "onboarding.cycle.title",
  disclaimer: "onboarding.disclaimer.title",
  cycleSetup: "onboarding.cycleSetup.title",
  pin: "onboarding.pin.title",
  device: "onboarding.device.title",
};

const HINTS: Partial<Record<Step, TranslationKey>> = {
  name: "onboarding.name.hint",
  form: "onboarding.form.hint",
  adult: "onboarding.adult.hint",
  tenure: "onboarding.tenure.hint",
  goals: "onboarding.goals.hint",
  cycle: "onboarding.cycle.hint",
};

type BodyProps = StepProps & { onSetPin: () => void; cycleValid: boolean };

const BODIES: Record<Step, (props: BodyProps) => ReactNode> = {
  name: (p) => <NameStep {...p} />,
  form: (p) => <FormStep {...p} />,
  adult: (p) => <AdultStep {...p} />,
  tenure: (p) => <TenureStep {...p} />,
  children: (p) => <ChildrenStep {...p} />,
  goals: (p) => <GoalsStep {...p} />,
  cycle: (p) => <CycleStep {...p} />,
  disclaimer: (p) => <DisclaimerStep {...p} />,
  cycleSetup: (p) => <CycleSetupStep {...p} valid={p.cycleValid} />,
  pin: (p) => <PinStep {...p} />,
  device: () => <DeviceStep />,
};

/** The local date as YYYY-MM-DD. */
function localDate(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  const year = String(d.getFullYear());
  return `${year}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function initialState(clock: { nowMs: () => number }): OnboardingState {
  return {
    ...initialOnboardingState,
    draft: { ...initialDraft, today: localDate(clock.nowMs()) },
  };
}

function useFinish(onDone: (profile: Profile) => void) {
  const { database } = usePlatform();
  const [saving, setSaving] = useState(false);
  const finish = async (draft: Draft) => {
    const result = buildResult(draft);
    if (!result || saving) return;
    setSaving(true);
    if (result.cycleSettings) {
      await createCycleSettingsRepository(database).save(result.cycleSettings);
    }
    // The profile goes last: when it exists, onboarding is complete.
    await createProfileRepository(database).save(result.profile);
    onDone(result.profile);
  };
  return { saving, finish };
}

interface FlowStepProps {
  invited: boolean;
  state: OnboardingState;
  dispatch: (action: OnboardingAction) => void;
  saving: boolean;
  onFinish: () => void;
  onSetPin: () => void;
  onRestore: () => void;
}
function FlowStep(props: FlowStepProps) {
  const { state, dispatch, saving, onFinish, onSetPin, onRestore } = props;
  const { draft, step } = state;
  const steps = stepsFor(draft);
  const hint = HINTS[step];
  useBack(step !== "name" && !saving, () => {
    dispatch({ type: "back" });
  });
  return (
    <StepFrame
      intro={
        Platform.OS === "android" && step === "name" ? (
          <Welcome invited={props.invited} />
        ) : null
      }
      title={t(TITLES[step])}
      hint={hint ? t(hint) : undefined}
      position={t("onboarding.stepOf", {
        current: steps.indexOf(step) + 1,
        total: steps.length,
      })}
      onBack={() => {
        dispatch({ type: "back" });
      }}
      nextLabel={t(isLastStep(state) ? "onboarding.finish" : "onboarding.next")}
      canContinue={canContinue(state) && !saving}
      onNext={() => {
        if (isLastStep(state)) onFinish();
        else dispatch({ type: "next" });
      }}
    >
      {BODIES[step]({
        draft,
        patch: (patch) => {
          dispatch({ type: "patch", patch });
        },
        onSetPin,
        cycleValid: canContinue({ step: "cycleSetup", draft }),
      })}
      {step === "name" && <RestoreEntry onPress={onRestore} />}
    </StepFrame>
  );
}

interface OnboardingProps {
  invited?: boolean;
  onDone: (profile: Profile) => void;
}

/**
 * Onboarding of one person on their own device (FR-ONB-01 to FR-ONB-06).
 * `onDone` gets the profile after it and the cycle settings are saved.
 */
export function OnboardingFlow(props: OnboardingProps) {
  const { onDone, invited = false } = props;
  const { clock } = usePlatform();
  const [state, dispatch] = useReducer(onboardingReducer, clock, initialState);
  const [settingPin, setSettingPin] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const { saving, finish } = useFinish(onDone);

  if (restoring) {
    return (
      <RestoreFlow
        onDone={onDone}
        onCancel={() => {
          setRestoring(false);
        }}
      />
    );
  }

  if (settingPin) {
    return (
      <PinSetup
        onDone={() => {
          setSettingPin(false);
          dispatch({ type: "patch", patch: { pinDecision: "set" } });
        }}
        onBack={() => {
          setSettingPin(false);
        }}
      />
    );
  }
  return (
    <FlowStep
      invited={invited}
      state={state}
      dispatch={dispatch}
      saving={saving}
      onFinish={() => void finish(state.draft)}
      onSetPin={() => {
        setSettingPin(true);
      }}
      onRestore={() => {
        setRestoring(true);
      }}
    />
  );
}
