/* Grades and school years, used by the choice of the year at the top of the site, the cohorts calculator and other screens. */
(function(){
"use strict";
const GRADES=['גן טרום חובה 3','גן טרום חובה 4','גן חובה','א','ב','ג','ד','ה','ו','ז','ח','ט','י','יא','יב','יג','יד'];
const HEB={2011:'תשע״א',2012:'תשע״ב',2013:'תשע״ג',2014:'תשע״ד',2015:'תשע״ה',2016:'תשע״ו',2017:'תשע״ז',2018:'תשע״ח',2019:'תשע״ט',2020:'תש״פ',2021:'תשפ״א',2022:'תשפ״ב',2023:'תשפ״ג',2024:'תשפ״ד',2025:'תשפ״ה',2026:'תשפ״ו',2027:'תשפ״ז',2028:'תשפ״ח',2029:'תשפ״ט',2030:'תש״ץ',2031:'תשצ״א',2032:'תשצ״ב',2033:'תשצ״ג',2034:'תשצ״ד',2035:'תשצ״ה'};
/* birth year of most pupils in grade i of GRADES, and the school year (by its ending year) at a date */
const birthYear=(y,i)=>y-4-i,schoolYear=d=>d.getMonth()>=8?d.getFullYear()+1:d.getFullYear();
window.MosditCohort={GRADES,HEB,birthYear,schoolYear};
})();
