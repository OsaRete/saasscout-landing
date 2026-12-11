import "server-only";
import { admittedValidationFamilies, assertValidationOperation, assertValidationFamily, getValidationReleasePolicy } from "./release-policy";
import { ownedValidationVersion, ownedValidationExperiment, ownedValidationSession } from "./resource-policy";
import type { SupabaseAdminClient } from "@/lib/supabase/server-admin";
import { experimentAllowanceMessage, ValidationServerError } from "./contracts";
import { resolveWeeklyOpportunity, WeeklyOpportunityUnavailable } from "../../weekly-editorial/read.ts";
import { WEEKLY_BEATS } from "../../weekly-editorial/contract.ts";
import { classifyOwnedLookup } from "./owned-lookup";

type Row = Record<string, unknown>;
const safe = (error: { code?: string } | null, fallback: ValidationServerError): never => { if (error?.code === "23505") throw new ValidationServerError(409, "constraint_conflict", fallback.message); throw fallback; };
const interviewObservationFailure = (error: { code?: string } | null): never => { if (error?.code === "22023") throw new ValidationServerError(400,"invalid_request","Invalid interview question reference."); if (error?.code === "23505") throw new ValidationServerError(409,"idempotency_conflict","This observation command conflicts with an earlier submission."); throw new ValidationServerError(500,"constraint_conflict","Could not record interview observation."); };

export class ValidationRepository {
  constructor(private readonly db: SupabaseAdminClient) {}
  private async owned(table: string, ownerId: string, id: string, columns = "*"): Promise<Row> { const result=classifyOwnedLookup(await this.db.from(table).select(columns).eq("id", id).eq("owner_id", ownerId).maybeSingle()); if(!result.ok){if(result.failure==="lookup_failed")throw new ValidationServerError(503,"validation_owned_lookup_failed","Validation is temporarily unavailable. Please try again.");throw new ValidationServerError(404,"not_found","Validation resource not found.");}return result.data as unknown as Row; }
  async listSubjects(ownerId: string) {assertValidationOperation("subject.list","GET");
    const { data, error } = await this.db.from("validation_subjects").select("id,creation_origin,label,context_snapshot,status,created_at").eq("owner_id", ownerId).order("created_at", { ascending: false }).limit(100);
    if (error) safe(error, new ValidationServerError(500, "constraint_conflict", "Could not read validation subjects."));
    return Promise.all((data ?? []).map(async subject => {
      const id=String(subject.id); const [hypotheses, experiments]=await Promise.all([
        this.db.from("validation_hypothesis_versions").select("version_number,problem_claim").eq("owner_id",ownerId).eq("subject_id",id).order("version_number",{ascending:false}).limit(1),
        this.db.from("validation_experiment_versions").select("id,experiment_id,lifecycle,version_number,family").eq("owner_id",ownerId).eq("subject_id",id).in("family",admittedValidationFamilies()),
      ]);
      const interviewVersionIds=(experiments.data??[]).filter(row=>row.family==="customer_interview").map(row=>row.id);
      const observations=interviewVersionIds.length ? await this.db.from("validation_evidence_observations").select("id",{count:"exact",head:true}).eq("owner_id",ownerId).eq("subject_id",id).in("experiment_version_id",interviewVersionIds) : {count:0,error:null};
      if(hypotheses.error||experiments.error||observations.error) throw new ValidationServerError(500,"constraint_conflict","Could not read validation subjects.");
      const latestVersions=new Map<string,Row>(); for(const row of experiments.data??[]){const prior=latestVersions.get(String(row.experiment_id));if(!prior||Number(row.version_number)>Number(prior.version_number))latestVersions.set(String(row.experiment_id),row as Row)}
      return {...subject,latest_hypothesis:hypotheses.data?.[0]??null,experiment_count:latestVersions.size,experiment_lifecycles:[...latestVersions.values()].map(row=>String(row.lifecycle)),observation_count:observations.count??0};
    }));
  }
  async getSubject(ownerId: string, id: string) {assertValidationOperation("subject.read","GET");
    const subject=await this.owned("validation_subjects",ownerId,id,"id,creation_origin,label,context_snapshot,status,created_at");
    const policy=getValidationReleasePolicy();
    const visible=await this.db.from("validation_experiment_versions").select("id,experiment_id,family").eq("owner_id",ownerId).eq("subject_id",id).in("family",admittedValidationFamilies());
    if(visible.error)throw new ValidationServerError(503,"validation_owned_lookup_failed","Validation resource is unavailable.");
    const versionIds=(visible.data??[]).map(row=>row.id), experimentIds=(visible.data??[]).map(row=>row.experiment_id);
    const interviewIds=(visible.data??[]).filter(row=>row.family==="customer_interview").map(row=>row.id);
    const surveyIds=(visible.data??[]).filter(row=>row.family==="survey").map(row=>row.id);
    const interviewExperimentIds=(visible.data??[]).filter(row=>row.family==="customer_interview").map(row=>row.experiment_id);
    const empty={data:[],error:null,count:0};
    const [links,hypotheses,versions,experiments,experimentVersions,participants,observations,interviewPlans,interviewSessions,surveyPlans,surveyPublications,experimentAllowance]=await Promise.all([
      this.db.from("validation_subject_links").select("id,source_type,source_row_id,source_version,link_role,context_snapshot,created_at").eq("owner_id",ownerId).eq("subject_id",id),
      this.db.from("validation_hypotheses").select("id,status,created_at").eq("owner_id",ownerId).eq("subject_id",id),
      this.db.from("validation_hypothesis_versions").select("id,hypothesis_id,version_number,target_segment,problem_claim,expected_observable_behavior,commercial_assumption,support_criteria,contradiction_criteria,inconclusive_criteria,scope_included,scope_excluded,supersedes_version_id,created_at").eq("owner_id",ownerId).eq("subject_id",id).order("version_number",{ascending:false}),
      versionIds.length ? this.db.from("validation_experiments").select("id,visibility,created_at").eq("owner_id",ownerId).eq("subject_id",id).in("id",experimentIds) : Promise.resolve(empty),
      versionIds.length ? this.db.from("validation_experiment_versions").select("id,experiment_id,hypothesis_version_id,version_number,family,target_audience,collection_method,design_snapshot,screening_criteria,consent_privacy_mode,lifecycle,started_at,completed_at,cancelled_at,supersedes_version_id,created_at").eq("owner_id",ownerId).eq("subject_id",id).order("version_number",{ascending:false}).in("id",versionIds) : Promise.resolve(empty),
      policy.privateInterviews ? this.db.from("validation_participants").select("id,experiment_id,identity_mode,pseudonymous_reference,status,consent_mode,consent_purpose,consent_captured_at,created_at",{count:"exact"}).eq("owner_id",ownerId).or(interviewExperimentIds.length ? `experiment_id.is.null,experiment_id.in.(${interviewExperimentIds.join(",")})` : "experiment_id.is.null") : Promise.resolve(empty),
      policy.privateInterviews && interviewIds.length ? this.db.from("validation_evidence_observations").select("id,experiment_version_id,participant_id,interview_session_id,hypothesis_version_id,origin,modality,source_type,collected_by,observed_at,collected_at,statement_kind:observation_content->>statementKind,category:observation_content->>category,content:observation_content->>content,question_attribution:observation_content->questionAttribution").eq("owner_id",ownerId).eq("subject_id",id).order("collected_at",{ascending:false}).in("experiment_version_id",interviewIds) : Promise.resolve(empty),
      policy.privateInterviews && interviewIds.length ? this.db.from("validation_interview_plan_versions").select("id,experiment_id,experiment_version_id,version_number,questions,supersedes_plan_version_id,created_at").eq("owner_id",ownerId).order("version_number",{ascending:false}).in("experiment_version_id",interviewIds) : Promise.resolve(empty),
      policy.privateInterviews && interviewIds.length ? this.db.from("validation_interview_sessions").select("id,experiment_id,experiment_version_id,hypothesis_version_id,participant_id,interview_plan_version_id,status,participant_relevance,started_at,completed_at,cancelled_at,created_at").eq("owner_id",ownerId).order("created_at",{ascending:false}).in("experiment_version_id",interviewIds) : Promise.resolve(empty),
      policy.privateSurveys && surveyIds.length ? this.db.from("validation_survey_plan_versions").select("id,experiment_id,experiment_version_id,version_number,title,purpose,questions,supersedes_survey_plan_version_id,created_at").eq("owner_id",ownerId).eq("subject_id",id).order("version_number",{ascending:false}).in("experiment_version_id",surveyIds) : Promise.resolve(empty),
      policy.privateSurveys && surveyIds.length ? this.db.from("validation_survey_publications").select("id,experiment_id,experiment_version_id,survey_plan_version_id,state,published_at,revoked_at,expires_at").eq("owner_id",ownerId).eq("subject_id",id).order("published_at",{ascending:false}).in("experiment_version_id",surveyIds) : Promise.resolve(empty),
      this.db.rpc("validation_experiment_remaining", { p_owner_id: ownerId }),
    ]); if([links,hypotheses,versions,experiments,experimentVersions,participants,observations,interviewPlans,interviewSessions,surveyPlans,surveyPublications,experimentAllowance].some(x=>x.error)) throw new ValidationServerError(500,"constraint_conflict","Could not read validation workspace.");
    const hypothesisRows=(hypotheses.data??[]).map(h=>({...h,versions:(versions.data??[]).filter(v=>v.hypothesis_id===h.id)}));
    const experimentRows=(experiments.data??[]).map(e=>({...e,versions:(experimentVersions.data??[]).filter(v=>v.experiment_id===e.id)}));
    const observationIds=new Set((observations.data??[]).map(o=>o.id));
    const childClassifications=observationIds.size ? await this.db.from("validation_evidence_classifications").select("id,observation_id,polarity,classification_source,authority_status,rationale,classified_at,supersedes_classification_id").eq("owner_id",ownerId).in("observation_id",[...observationIds]).order("classified_at",{ascending:false}).order("id",{ascending:true}) : empty;
    if(childClassifications.error)throw new ValidationServerError(503,"validation_owned_lookup_failed","Validation resource is unavailable.");
    return {subject,links:links.data??[],hypotheses:hypothesisRows,experiments:experimentRows,experiment_remaining:experimentAllowance.data,participant_count:participants.count??0,participants:participants.data??[],observations:observations.data??[],classifications:childClassifications.data??[],interview_plans:interviewPlans.data??[],interview_sessions:interviewSessions.data??[],survey_plans:surveyPlans.data??[],survey_publications:surveyPublications.data??[]};
  }
  async verifyUpstream(ownerId: string, type: string, id: string) {
    if (type === "weekly" && id.includes(":")) {
      try {
        const { key, opportunity, synthetic } = await resolveWeeklyOpportunity(ownerId, id, this.db);
        return {
          label: WEEKLY_BEATS[key].label,
          description: synthetic
            ? `Synthetic local acceptance edition. Editorial hypothesis for private validation. ${opportunity.problem}`
            : `Editorial hypothesis for private validation. ${opportunity.problem}`,
          ...(synthetic ? { synthetic: true } : {}),
        };
      } catch (error) {
        if (error instanceof WeeklyOpportunityUnavailable) throw new ValidationServerError(404, "not_found", "Weekly opportunity not found.");
        throw new ValidationServerError(503, "validation_owned_lookup_failed", "Research context is temporarily unavailable.");
      }
    }
    const sources = new Map([
      ["saved_idea", ["saved_ideas", "opportunity_id"]],
      ["opportunity", ["opportunities", "label:title,description:pain"]],
      ["discover", ["discovered_problems", "label:problem_title,description:problem_summary"]],
      ["scan", ["scan", "label:market"]],
      ["weekly", ["weekly_intelligence_runs", "description:summary"]],
    ]);
    const source = sources.get(type);
    if (!source) throw new ValidationServerError(400, "invalid_request", "Unsupported provenance type.");
    const [table, columns] = source;
    const query = this.db.from(table).select(`id,${columns}`).eq("id", id).eq("user_id", ownerId);
    const lookup = classifyOwnedLookup(await (type === "weekly" ? query.eq("is_global", false) : query).maybeSingle());
    if (!lookup.ok) {
      if (lookup.failure === "lookup_failed")
        throw new ValidationServerError(503, "validation_owned_lookup_failed", "Research context is temporarily unavailable.");
      throw new ValidationServerError(404, "not_found", "Upstream resource not found.");
    }
    return lookup.data as unknown as Row;
  }
  async readSource(ownerId: string, type: string, id: string) {
    assertValidationOperation("subject.source", "GET");
    const source = await this.verifyUpstream(ownerId, type, id);
    const context = type === "saved_idea"
      ? await this.verifyUpstream(ownerId, "opportunity", String(source.opportunity_id))
      : source;
    return {
      label: typeof context.label === "string" ? context.label.slice(0, 200) : "",
      description: typeof context.description === "string" ? context.description.slice(0, 4000) : "",
    };
  }
  async createSubject(ownerId: string, row: Row, link?: Row) {assertValidationOperation("subject.create","POST"); if (link) {
    const upstream = await this.verifyUpstream(ownerId, String(link.source_type), String(link.source_row_id));
    if (link.source_type === "weekly" && String(link.source_row_id).includes(":")) link = { ...link, source_version: "weekly-editorial@1", context_snapshot: upstream };
  } const { data, error } = await this.db.rpc("validation_create_subject", { p_owner_id: ownerId, p_creation_origin: row.creation_origin, p_label: row.label, p_context_snapshot: row.context_snapshot, p_source_type: link?.source_type ?? null, p_source_row_id: link?.source_row_id ?? null, p_source_version: link?.source_version ?? null, p_link_context_snapshot: link?.context_snapshot ?? {} }); if (error || !data) safe(error, new ValidationServerError(409,"constraint_conflict","Could not create validation subject.")); return data as Row; }
  async addSubjectLink(ownerId: string, subjectId: string, row: Row) {assertValidationOperation("subject.link","POST"); await this.owned("validation_subjects",ownerId,subjectId,"id"); const upstream = await this.verifyUpstream(ownerId,String(row.source_type),String(row.source_row_id));
  if (row.source_type === "weekly" && String(row.source_row_id).includes(":")) row = { ...row, source_version: "weekly-editorial@1", context_snapshot: upstream };
  const { data,error }=await this.db.from("validation_subject_links").upsert([{...row,owner_id:ownerId,subject_id:subjectId}],{onConflict:"owner_id,subject_id,source_type,source_row_id,link_role",ignoreDuplicates:true}).select("id,subject_id,source_type,source_row_id,source_version,link_role,context_snapshot,created_at").single(); if(error||!data) safe(error,new ValidationServerError(409,"constraint_conflict","Could not add subject link.")); return data; }
  async createHypothesis(ownerId:string, subjectId:string, version:Row) {assertValidationOperation("hypothesis.create","POST"); await this.owned("validation_subjects",ownerId,subjectId,"id"); const {data,error}=await this.db.rpc("validation_create_hypothesis",{p_owner_id:ownerId,p_subject_id:subjectId,...version}); if(error||!data) safe(error,new ValidationServerError(409,"version_conflict","Could not create hypothesis.")); return data; }
  async createHypothesisVersion(ownerId:string,hypothesisId:string,version:Row){assertValidationOperation("hypothesis.version","POST"); await this.owned("validation_hypotheses",ownerId,hypothesisId,"id"); const {data,error}=await this.db.rpc("validation_append_hypothesis_version",{p_owner_id:ownerId,p_hypothesis_id:hypothesisId,...version}); if(error||!data) safe(error,new ValidationServerError(409,"version_conflict","Could not append hypothesis version.")); return data; }
  async createExperiment(ownerId: string, subjectId: string, version: Row, requestId?: string) {
    assertValidationOperation("experiment.create", "POST");
    assertValidationFamily(version.p_family);
    await this.owned("validation_subjects", ownerId, subjectId, "id");
    const hypothesis = await this.owned("validation_hypothesis_versions", ownerId, String(version.p_hypothesis_version_id), "id,subject_id");
    if (hypothesis.subject_id !== subjectId) throw new ValidationServerError(404, "not_found", "Validation resource not found.");
    const args = { p_owner_id: ownerId, p_subject_id: subjectId, ...version };
    const { data, error } = requestId
      ? await this.db.rpc("validation_create_experiment_idempotent", { ...args, p_request_id: requestId })
      : await this.db.rpc("validation_create_experiment", args);
    if (error?.code === "PVA01") throw new ValidationServerError(409, "experiment_allowance_reached", experimentAllowanceMessage);
    if (error?.code === "PVA02") throw new ValidationServerError(409, "idempotency_conflict", "This experiment request conflicts with an earlier submission.");
    if (error || !data) safe(error, new ValidationServerError(409, "version_conflict", "Could not create experiment."));
    return data;
  }
  async appendExperimentVersion(ownerId:string,experimentId:string,version:Row){assertValidationOperation("experiment.version","POST");assertValidationFamily(version.p_family);await ownedValidationExperiment(this.db,ownerId,experimentId); const ex=await this.owned("validation_experiments",ownerId,experimentId,"id,subject_id"); const hv=await this.owned("validation_hypothesis_versions",ownerId,String(version.p_hypothesis_version_id),"id,subject_id"); if(ex.subject_id!==hv.subject_id) throw new ValidationServerError(404,"not_found","Validation resource not found."); const {data,error}=await this.db.rpc("validation_append_experiment_version",{p_owner_id:ownerId,p_experiment_id:experimentId,...version}); if(error?.code==="PVA01")throw new ValidationServerError(409,"experiment_allowance_reached",experimentAllowanceMessage); if(error||!data)safe(error,new ValidationServerError(409,"version_conflict","Could not append experiment version.")); return data; }
  async transition(ownerId:string,id:string,from:string,to:string){assertValidationOperation("experiment.transition","POST"); await ownedValidationVersion(this.db,ownerId,id); const {data,error}=await this.db.rpc("validation_transition_experiment_version",{p_owner_id:ownerId,p_version_id:id,p_expected_lifecycle:from,p_target_lifecycle:to}); if(error||!data) throw new ValidationServerError(409,"invalid_lifecycle_transition","Experiment lifecycle changed or transition is invalid."); return data; }
  async createParticipant(ownerId:string,row:Row){assertValidationOperation("participant.create","POST"); if(row.experiment_id) await ownedValidationExperiment(this.db,ownerId,String(row.experiment_id),"customer_interview"); const {data,error}=await this.db.from("validation_participants").insert([{...row,owner_id:ownerId}]).select("id,experiment_id,identity_mode,pseudonymous_reference,status,consent_mode,consent_purpose,consent_captured_at,created_at").single(); if(error||!data)safe(error,new ValidationServerError(409,"constraint_conflict","Could not create participant.")); return data; }
  async observation(ownerId:string,row:Row){assertValidationOperation("observation.generic","POST"); const ev=await this.owned("validation_experiment_versions",ownerId,String(row.experiment_version_id),"id,experiment_id,hypothesis_version_id,hypothesis_id,subject_id"); if(row.participant_id){const p=await this.owned("validation_participants",ownerId,String(row.participant_id),"id,experiment_id"); if(p.experiment_id&&p.experiment_id!==ev.experiment_id)throw new ValidationServerError(409,"participant_scope_mismatch","Participant is scoped to another experiment.");} const {data,error}=await this.db.rpc("validation_record_observation",{p_owner_id:ownerId,p_experiment_version_id:String(row.experiment_version_id),p_participant_id:row.participant_id?String(row.participant_id):null,p_origin:row.origin,p_modality:row.modality,p_behavioral_event_type:row.behavioral_event_type??null,p_observed_at:row.observed_at,p_source_type:String(row.source_type),p_source_reference:row.source_reference??null,p_collected_by:row.collected_by,p_observation_content:row.observation_content,p_content_fingerprint:row.content_fingerprint??null,p_ingestion_key:row.ingestion_key??null,p_participant_independence_key:row.participant_independence_key??null,p_independence_relationship:row.independence_relationship,p_anonymous_independence_uncertain:row.anonymous_independence_uncertain}); if(error||!data)safe(error,new ValidationServerError(409,"idempotency_conflict","Could not record observation.")); return data; }
  async classify(ownerId: string, row: Row) {
    assertValidationOperation("classification.create", "POST");
    const observation = await this.owned("validation_evidence_observations", ownerId, String(row.observation_id), "id,experiment_version_id");
    await ownedValidationVersion(this.db, ownerId, String(observation.experiment_version_id), "customer_interview");
    if (row.supersedes_classification_id) {
      const prior = await this.owned("validation_evidence_classifications", ownerId, String(row.supersedes_classification_id), "id,observation_id");
      if (prior.observation_id !== observation.id)
        throw new ValidationServerError(404, "not_found", "Validation resource not found.");
    }
    const { data, error } = await this.db.rpc("validation_insert_founder_classification", {
      p_owner_id: ownerId,
      p_observation_id: observation.id,
      p_polarity: row.polarity,
      p_rationale: row.rationale ?? null,
      p_supersedes_classification_id: row.supersedes_classification_id ?? null,
    });
    if (error?.code === "P0002")
      throw new ValidationServerError(404, "not_found", "Validation resource not found.");
    if (error || !data)
      safe(error, new ValidationServerError(
        error?.code === "23505" ? 409 : 503, "constraint_conflict", "Could not save the classification. Reload the observation and review its current classification.",
      ));
    return data;
  }
  async createInterviewPlan(ownerId:string,row:Row){assertValidationOperation("interview.plan","POST");await ownedValidationVersion(this.db,ownerId,String(row.p_experiment_version_id),"customer_interview");const{data,error}=await this.db.rpc("validation_create_interview_plan",{p_owner_id:ownerId,...row});if(error||!data)safe(error,new ValidationServerError(409,"constraint_conflict","Could not save interview plan."));return data;}
  async createInterviewSession(ownerId:string,row:Row){assertValidationOperation("interview.create","POST");await ownedValidationVersion(this.db,ownerId,String(row.p_experiment_version_id),"customer_interview");await this.owned("validation_participants",ownerId,String(row.p_participant_id),"id");const plan=await this.owned("validation_interview_plan_versions",ownerId,String(row.p_interview_plan_version_id),"id,experiment_id,experiment_version_id");const ev=await ownedValidationVersion(this.db,ownerId,String(row.p_experiment_version_id),"customer_interview");if(plan.experiment_version_id!==ev.id||plan.experiment_id!==ev.experiment_id)throw new ValidationServerError(404,"not_found","Validation resource is unavailable.");const{data,error}=await this.db.rpc("validation_create_interview_session",{p_owner_id:ownerId,...row});if(error||!data)safe(error,new ValidationServerError(409,"constraint_conflict","Could not create interview."));return data;}
  async readInterviewNotes(ownerId: string, id: string) {
    assertValidationOperation("interview.notes", "GET");
    await ownedValidationSession(this.db, ownerId, id);
    return this.owned("validation_interview_sessions", ownerId, id, "notes");
  }
  async updateInterviewSession(ownerId:string,id:string,row:Row){assertValidationOperation("interview.update","POST");await ownedValidationSession(this.db,ownerId,id);const{data,error}=await this.db.rpc("validation_update_interview_session",{p_owner_id:ownerId,p_session_id:id,...row});if(error||!data)safe(error,new ValidationServerError(409,"constraint_conflict","Could not update interview."));return data;}
  async recordInterviewObservation(ownerId:string,row:Row){assertValidationOperation("interview.observation","POST");await ownedValidationSession(this.db,ownerId,String(row.p_interview_session_id));const{data,error}=await this.db.rpc("validation_record_interview_observation_v2",{p_owner_id:ownerId,...row});if(error||!data)interviewObservationFailure(error);return data;}
}
