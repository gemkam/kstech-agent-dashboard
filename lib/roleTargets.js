// Which company types hire each kind of job title. Used on Find jobs when a job title is picked.
// Types must be names from BUYER_TYPES (lib/liveSearch.js).
const ROLE_RULES = [
  [/\bai\b|artificial intelligence|machine learning|\bllm\b|\brag\b|prompt|automation/i, [
    ['offices', 'an AI developer to build tools and automate its work'], ['banks', 'AI developers for digital services and automation'],
    ['universities', 'AI developers for student services and research'], ['logistics', 'AI and automation for tracking and operations'],
    ['hospitals', 'AI tools for patient services and admin'], ['oil and gas', 'AI and data tools for operations'],
    ['manpower and recruitment', 'AI tools for screening and matching candidates'], ['hotels', 'AI assistants for guest services']]],
  [/\b(program+e?|project)\s*manag|\bpmo\b|delivery manag/i, [
    ['offices', 'a program or project manager to run IT projects'], ['banks', 'a program manager for technology projects'],
    ['oil and gas', 'a project manager for IT and operations projects'], ['construction and contracting', 'a project manager to coordinate projects'],
    ['universities', 'a program manager for campus IT projects'], ['logistics', 'a project manager for systems rollouts']]],
  [/business analy|systems analy|\bba\b/i, [
    ['offices', 'a business analyst to improve its processes and systems'], ['banks', 'a business analyst for digital and core banking'],
    ['logistics', 'a business analyst for operations systems'], ['oil and gas', 'a business analyst for its systems'],
    ['universities', 'a business analyst for student and admin systems']]],
  [/network|cisco|ccna|infrastructure|data cent|system admin|sysadmin/i, [
    ['offices', 'a network and infrastructure professional'], ['banks', 'network and infrastructure staff'],
    ['universities', 'staff for campus networks'], ['hospitals', 'network staff for hospital systems'],
    ['hotels', 'network staff for guest Wi-Fi and systems'], ['oil and gas', 'network and infrastructure staff']]],
  [/it support|help ?desk|service desk|desktop support|technical support/i, [
    ['schools', 'IT support for staff, labs and systems'], ['hospitals', 'IT support for hospital systems'],
    ['hotels', 'IT support for guest systems and POS'], ['offices', 'IT support and administration'],
    ['universities', 'IT support for campus users']]],
  [/it operations|it manag|head of it|it coordinator|it supervisor|operations manag/i, [
    ['universities', 'an IT operations lead for campus systems'], ['banks', 'IT operations staff'],
    ['hospitals', 'IT operations for hospital systems'], ['oil and gas', 'IT operations staff'],
    ['offices', 'an IT operations lead'], ['hotels', 'an IT lead for hotel systems']]],
  [/train|teach|lecturer|instructor|tutor/i, [
    ['training centres', 'trainers for its courses'], ['universities', 'lecturers and instructors'], ['schools', 'teachers and trainers']]],
  [/web|developer|software|programm|full.?stack/i, [
    ['offices', 'in-house developers'], ['banks', 'developers for digital banking'],
    ['universities', 'developers for its systems and website'], ['logistics', 'developers for operations software']]],
  [/business develop|sales|marketing|account manag/i, [
    ['offices', 'business development and sales staff'], ['car businesses', 'sales staff'], ['real estate offices', 'sales agents'], ['supermarkets', 'sales and marketing staff']]],
  [/admin|office manag|coordinator/i, [
    ['offices', 'administration staff'], ['schools', 'administration staff'], ['hospitals', 'administration staff'], ['construction and contracting', 'site and office administration']]],
]

export function targetsForRole(role, fallback = []) {
  const hit = ROLE_RULES.find(([re]) => re.test(String(role || '')))
  return hit ? hit[1].map(([type, why]) => ({ type, why })) : fallback
}
