const viewWorkspace=()=>{
 try{return window.parent!==window&&window.parent.location.origin===location.origin?window.parent.dadWorkspace:null;}catch{return null;}
};
document.addEventListener("click",e=>{
 const link=e.target.closest("[data-workspace-view]");
 const workspace=viewWorkspace();
 if(link&&workspace){e.preventDefault();workspace.go(link.dataset.workspaceView);}
});
